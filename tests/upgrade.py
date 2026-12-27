"""브라우저의 HTTP 캐시에 구버전이 있어도 오프라인 설치본은 새 화면과 함께 작동해야 한다."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
import os
import shutil

from playwright.sync_api import sync_playwright, expect


class CachedFiles(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'max-age=3600')
        super().end_headers()

    def log_message(self, *args):
        pass


def check(browser, root):
    src = Path(__file__).resolve().parents[1]
    for name in ('js', 'icons', 'fonts'):
        shutil.copytree(src / name, root / name)
    for pattern in ('*.html', '*.css', '*.js', '*.webmanifest', '*.svg'):
        for item in src.glob(pattern):
            shutil.copyfile(item, root / item.name)
    script = root / 'js/app.js'
    (root / 'old.html').write_text("<script>navigator.serviceWorker.register('./sw.js')</script>", encoding='utf-8')
    (root / 'sw.js').write_text("""
        self.addEventListener('install', e => e.waitUntil(
            caches.open('school-free-vold').then(c => c.add('./js/app.js'))));
        self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
    """, encoding='utf-8')
    script.write_text('window.oldVersion = true;', encoding='utf-8')
    # 초 단위 Last-Modified 값이 새 배포본과 겹치지 않게 한다.
    for old in (script, root / 'sw.js'):
        os.utime(old, (1609459200, 1609459200))
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(CachedFiles, directory=root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        url = f'http://127.0.0.1:{server.server_port}/'
        page = browser.new_page()
        page.set_default_timeout(8000)
        try:
            page.goto(url + 'old.html')
            page.wait_for_function("navigator.serviceWorker.controller !== null")
            assert page.evaluate("caches.match('./js/app.js').then(r => r.text())") == 'window.oldVersion = true;'
            shutil.copyfile(src / 'js/app.js', script)
            shutil.copyfile(src / 'sw.js', root / 'sw.js')
            page.evaluate("""async () => {
                navigator.serviceWorker.oncontrollerchange = () => { window.updated = true; };
                await (await navigator.serviceWorker.ready).update();
            }""")
            page.wait_for_function("window.updated")
            page.context.set_offline(True)
            page.goto(url)
            assert not page.evaluate('window.oldVersion'), '구버전 스크립트가 오프라인 캐시에 남았습니다.'
            page.locator('#home').click()
            expect(page.locator('#file')).to_be_focused()
            print('통과 · 구버전 HTTP 캐시가 남은 상태에서 새로 설치한 앱의 오프라인 첫 화면 이동')
        finally:
            page.close()
            server.shutdown()


if __name__ == '__main__':
    with TemporaryDirectory() as folder, sync_playwright() as pw:
        chromium = Path('/usr/bin/chromium')
        browser = pw.chromium.launch(executable_path=str(chromium) if chromium.exists() else None)
        check(browser, Path(folder))
        browser.close()
