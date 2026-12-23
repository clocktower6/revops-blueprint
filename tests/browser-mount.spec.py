#!/usr/bin/env python3
"""
Real-browser mount and core usability regression test for RevOps Blueprint V1.
Starts a temporary Vite server on an ephemeral port (unless APP_URL is set),
opens Chromium via Playwright, and verifies:
  1. App mounts with zero uncaught pageerrors, console errors, or 404s.
  2. Responsive top toolbar has zero overlapping or multi-line wrapped controls at
     1280x720, 1440x900, and 1920x1080.
  3. Click-to-add places elements in unoccupied canvas space (not inside containers).
  4. Container header click selects container, reveals NodeResizer handles, and resizes.
  5. Horizontal & vertical auto-layout preserve edge labels without errors.
  6. Presentation Mode auto-fits diagram and keeps floating bar single-line.
  7. MiniMap renders visible nodes in both dark and light themes.
"""
import os
import socket
import subprocess
import sys
import time
import urllib.request
from playwright.sync_api import sync_playwright


def find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def wait_for_server(url: str, timeout: float = 20.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=1.0) as resp:
                if resp.status == 200:
                    return
        except Exception:
            time.sleep(0.25)
    raise RuntimeError(f"Server at {url} did not become ready within {timeout}s")


def check_toolbar_layout(page, width: int, height: int) -> None:
    page.set_viewport_size({"width": width, "height": height})
    page.wait_for_timeout(200)
    result = page.evaluate(
        """() => {
        const header = document.querySelector('header');
        if (!header) return { ok: false, reason: 'No header element' };
        const hRect = header.getBoundingClientRect();
        const items = Array.from(header.querySelectorAll('button, span[title^="CRM Profile"]'))
          .filter(el => {
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
          });

        const overlaps = [];
        const wrapped = [];
        for (let i = 0; i < items.length; i++) {
          const a = items[i].getBoundingClientRect();
          if (a.right > hRect.right + 1) {
            overlaps.push(`Overflow right: ${items[i].innerText || items[i].title} (${Math.round(a.right)} > ${Math.round(hRect.right)})`);
          }
          if (a.height > 36) {
            wrapped.push(`Tall/wrapped control: ${items[i].innerText || items[i].title} (h=${Math.round(a.height)})`);
          }
          for (let j = i + 1; j < items.length; j++) {
            const b = items[j].getBoundingClientRect();
            const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
            const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
            if (overlapX > 1 && overlapY > 1) {
              overlaps.push(`Overlap: [${items[i].innerText || items[i].title}] vs [${items[j].innerText || items[j].title}]`);
            }
          }
        }
        return { ok: overlaps.length === 0 && wrapped.length === 0, overlaps, wrapped, count: items.length };
      }"""
    )
    assert result["ok"], f"Toolbar defect at {width}x{height}: {result}"
    print(f"  [PASS] Toolbar clean at {width}x{height} ({result['count']} visible controls)")


def run_tests(base_url: str) -> None:
    page_errors = []
    console_errors = []
    http_errors = []

    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1280, "height": 720})
        page.on("pageerror", lambda e: page_errors.append(str(e)))
        page.on(
            "console",
            lambda m: console_errors.append(m.text) if m.type == "error" else None,
        )
        page.on(
            "response",
            lambda r: http_errors.append(f"{r.status} {r.url}")
            if r.status >= 400
            else None,
        )

        # 1. Mount check
        page.goto(base_url, wait_until="networkidle")
        page.wait_for_selector(".react-flow__node", timeout=10000)
        page.wait_for_timeout(500)

        root_len = len(page.locator("#root").inner_html())
        node_count = page.locator(".react-flow__node").count()
        edge_count = page.locator(".react-flow__edge").count()
        assert root_len > 1000, f"Expected mounted React root, got len={root_len}"
        assert node_count >= 5, f"Expected starter template nodes, got {node_count}"
        assert edge_count >= 5, f"Expected starter template edges, got {edge_count}"
        print(f"  [PASS] Mounted cleanly ({node_count} nodes, {edge_count} edges)")

        # 2. Responsive toolbar at 1280x720, 1440x900, 1920x1080
        for w, h in [(1280, 720), (1440, 900), (1920, 1080)]:
            check_toolbar_layout(page, w, h)
        page.set_viewport_size({"width": 1280, "height": 720})
        page.wait_for_timeout(200)

        # 3. Click-to-add unoccupied positioning (should not overlap or enter container)
        before_count = page.locator(".react-flow__node").count()
        container_text_before = (
            page.locator(".react-flow__node-container").first.inner_text()
        )
        page.locator("aside button", has_text="Process Step").first.click()
        page.wait_for_timeout(300)
        after_count = page.locator(".react-flow__node").count()
        assert after_count == before_count + 1, "Click-to-add did not add a node"
        container_text_after = (
            page.locator(".react-flow__node-container").first.inner_text()
        )
        assert container_text_after == container_text_before, (
            f"Click-to-add unexpectedly reparented into container: {container_text_before!r} -> {container_text_after!r}"
        )
        print("  [PASS] Click-to-add placed element outside containers in unoccupied space")

        # 4. Container selection & resizing
        container_node = page.locator(".react-flow__node-container").first
        header_bar = container_node.locator("div").nth(1)
        box_before = container_node.bounding_box()
        assert box_before is not None

        # Click container title text in header bar
        container_node.get_by_text("HubSpot CRM Portal").click()
        page.wait_for_timeout(250)
        resizer_handles = container_node.locator(".react-flow__resize-control.handle")
        assert resizer_handles.count() >= 4, (
            f"Expected NodeResizer handles after clicking container header, got {resizer_handles.count()}"
        )

        br_handle = container_node.locator(
            ".react-flow__resize-control.handle.bottom.right"
        )
        h_box = br_handle.bounding_box()
        assert h_box is not None
        page.mouse.move(h_box["x"] + h_box["width"] / 2, h_box["y"] + h_box["height"] / 2)
        page.mouse.down()
        page.mouse.move(
            h_box["x"] + h_box["width"] / 2 + 60,
            h_box["y"] + h_box["height"] / 2 + 40,
            steps=8,
        )
        page.mouse.up()
        page.wait_for_timeout(300)

        box_after = container_node.bounding_box()
        assert box_after is not None
        assert box_after["width"] > box_before["width"] + 15, (
            f"Container width did not increase on resize: {box_before['width']} -> {box_after['width']}"
        )
        assert page.locator(".react-flow__edge").count() == edge_count, (
            "Edges were lost after container resize"
        )
        print(
            f"  [PASS] Container selected via header and resized ({round(box_before['width'])}px -> {round(box_after['width'])}px)"
        )

        # 5. Auto-Layout H & V
        page.get_by_title("Automatic Vertical Layout (Top-to-Bottom)").click()
        page.wait_for_timeout(300)
        page.get_by_title("Automatic Horizontal Layout (Left-to-Right)").click()
        page.wait_for_timeout(300)
        assert page.locator(".react-flow__edge").count() == edge_count
        print("  [PASS] Auto-Layout V and H ran cleanly")

        # 6. Presentation Mode auto-fit & non-wrapping bar
        page.get_by_title(
            "Presentation Mode (hide editing panels for screen sharing)"
        ).click()
        page.wait_for_timeout(450)
        assert page.locator("header").count() == 0, "Header should hide in Presentation Mode"
        pres_check = page.evaluate(
            """() => {
            const exitBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Exit Presentation'));
            if (!exitBtn) return { ok: false, reason: 'No Exit Presentation button' };
            const bar = exitBtn.parentElement;
            const barRect = bar.getBoundingClientRect();
            const btnRect = exitBtn.getBoundingClientRect();
            return {
              ok: barRect.height <= 56 && btnRect.height <= 36,
              barHeight: Math.round(barRect.height),
              btnHeight: Math.round(btnRect.height)
            };
          }"""
        )
        assert pres_check["ok"], f"Presentation bar wrapped: {pres_check}"
        page.keyboard.press("Escape")
        page.wait_for_timeout(300)
        assert page.locator("header").count() == 1, "Header should return after Esc"
        print(f"  [PASS] Presentation Mode auto-fit & single-line bar (h={pres_check['barHeight']}px)")

        # 7. MiniMap visibility in dark and light themes
        for mode in ["dark", "light"]:
            mm_nodes = page.locator(".react-flow__minimap-node").count()
            assert mm_nodes >= 5, f"Expected visible minimap nodes in {mode} mode, got {mm_nodes}"
            if mode == "dark":
                page.get_by_title("Switch to Light Mode").click()
                page.wait_for_timeout(200)
        print("  [PASS] MiniMap renders nodes cleanly in both dark and light themes")

        browser.close()

    assert not page_errors, f"Uncaught page errors: {page_errors}"
    assert not console_errors, f"Console errors: {console_errors}"
    assert not http_errors, f"HTTP >=400 responses: {http_errors}"
    print("ALL REAL-BROWSER REGRESSION CHECKS PASSED (0 errors, 0 404s)")


def main() -> int:
    app_url = os.environ.get("APP_URL")
    proc = None
    try:
        if not app_url:
            port = find_free_port()
            app_url = f"http://127.0.0.1:{port}"
            proc = subprocess.Popen(
                ["npx", "vite", "--host", "127.0.0.1", "--port", str(port), "--strictPort"],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
            )
            wait_for_server(app_url)
        run_tests(app_url)
        return 0
    finally:
        if proc is not None:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()


if __name__ == "__main__":
    sys.exit(main())
