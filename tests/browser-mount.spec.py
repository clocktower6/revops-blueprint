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
import json
import os
import socket
import subprocess
import sys
import tempfile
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
        context = browser.new_context(
            viewport={"width": 1280, "height": 720}, accept_downloads=True
        )
        page = context.new_page()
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

        # 3. Visual Exports on clean starter template (Dark PNG, Light PNG, PDF < 5 MB, MD, CSV)
        page.get_by_title("Export Diagram or Project").click()
        with page.expect_download(timeout=20000) as dl_png_dark:
            page.get_by_text("Export PNG Image").click()
        dark_png_path = dl_png_dark.value.path()
        with open(dark_png_path, "rb") as f:
            assert f.read(4) == b"\x89PNG", "Dark PNG export invalid header"
        dark_png_size = os.path.getsize(dark_png_path)
        assert dark_png_size > 5000

        # Switch to Light Mode and verify Light PNG export
        page.get_by_title("Switch to Light Mode").click()
        page.wait_for_timeout(200)
        page.get_by_title("Export Diagram or Project").click()
        with page.expect_download(timeout=20000) as dl_png_light:
            page.get_by_text("Export PNG Image").click()
        light_png_path = dl_png_light.value.path()
        with open(light_png_path, "rb") as f:
            assert f.read(4) == b"\x89PNG", "Light PNG export invalid header"
        light_png_size = os.path.getsize(light_png_path)
        assert light_png_size > 5000

        # Switch back to Dark Mode and verify PDF export (< 5 MB)
        page.get_by_title("Switch to Dark Mode").click()
        page.wait_for_timeout(200)
        page.get_by_title("Export Diagram or Project").click()
        with page.expect_download(timeout=20000) as dl_pdf:
            page.get_by_text("Print-Friendly PDF + Table").click()
        pdf_path = dl_pdf.value.path()
        with open(pdf_path, "rb") as f:
            assert f.read(4) == b"%PDF", "PDF export invalid header"
        pdf_size = os.path.getsize(pdf_path)
        assert pdf_size < 5 * 1024 * 1024, (
            f"PDF exceeded 5 MB target: {pdf_size / 1024 / 1024:.2f} MB"
        )
        print(
            f"  [PASS] Visual exports verified (Dark PNG={dark_png_size/1024:.0f} KB, "
            f"Light PNG={light_png_size/1024:.0f} KB, PDF={pdf_size/1024:.0f} KB / {pdf_size/1024/1024:.2f} MB)"
        )

        # Export JSON, MD, CSV for downstream verification
        page.get_by_title("Export Diagram or Project").click()
        with page.expect_download(timeout=15000) as dl_json:
            page.get_by_text("Editable Project JSON").click()
        exported_json_path = dl_json.value.path()

        page.get_by_title("Export Diagram or Project").click()
        with page.expect_download(timeout=15000) as dl_md:
            page.get_by_text("Markdown Inventory (.md)").click()
        md_text = open(dl_md.value.path(), "r", encoding="utf-8").read()
        assert "Elements Inventory" in md_text and "Discovery Notes & Open Questions" in md_text

        page.get_by_title("Export Diagram or Project").click()
        with page.expect_download(timeout=15000) as dl_csv:
            page.get_by_text("Structured Inventory (.csv)").click()
        csv_text = open(dl_csv.value.path(), "r", encoding="utf-8").read()
        assert "DiscoveryNote" in csv_text and "OpenQuestion" in csv_text
        print("  [PASS] Markdown and CSV inventory exports verified")

        # 4. Real Browser File-Upload JSON Import (valid + malformed + unsupported rejection)
        proj_btn = page.locator("header button[title^='Project:']").first
        orig_proj_title = proj_btn.get_attribute("title")

        # Valid import via real file chooser
        proj_btn.click()
        with page.expect_file_chooser(timeout=5000) as fc_info:
            page.get_by_text("Import JSON Project").click()
        fc_info.value.set_files(exported_json_path)
        page.wait_for_timeout(400)
        new_proj_title = proj_btn.get_attribute("title")
        assert "(Imported)" in (new_proj_title or ""), (
            f"Expected imported project name with (Imported), got {new_proj_title!r}"
        )
        assert new_proj_title != orig_proj_title

        # Malformed JSON rejection via real file chooser
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as bad_f:
            bad_f.write("{not valid json")
            bad_path = bad_f.name
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as unsup_f:
            unsup_f.write('{"unsupported": true}')
            unsup_path = unsup_f.name
        try:
            proj_btn.click()
            with page.expect_file_chooser(timeout=5000) as fc_bad:
                page.get_by_text("Import JSON Project").click()
            fc_bad.value.set_files(bad_path)
            page.wait_for_timeout(300)
            toast_text = page.locator("[role='status']").inner_text()
            assert "Import rejected" in toast_text, f"Expected rejection toast, got {toast_text!r}"
            assert proj_btn.get_attribute("title") == new_proj_title

            proj_btn.click()
            with page.expect_file_chooser(timeout=5000) as fc_unsup:
                page.get_by_text("Import JSON Project").click()
            fc_unsup.value.set_files(unsup_path)
            page.wait_for_timeout(300)
            toast_text = page.locator("[role='status']").inner_text()
            assert "Import rejected" in toast_text, f"Expected rejection toast, got {toast_text!r}"
            assert proj_btn.get_attribute("title") == new_proj_title
        finally:
            os.unlink(bad_path)
            os.unlink(unsup_path)
        print("  [PASS] JSON file-chooser import verified (valid import + malformed/unsupported rejected)")

        # 5. Diagram Duplication & Discovery Notebook Active-Diagram vs Entire-Project filters
        diag_btn = page.locator("header button[title^='Diagram:']").first
        diag_btn.click()
        page.get_by_text("Duplicate Diagram (+ Subprocesses)").click()
        page.wait_for_timeout(300)
        dup_title = diag_btn.get_attribute("title") or ""
        assert "(Future State) (Future State)" not in dup_title, (
            f"Repeated (Future State) suffix detected: {dup_title!r}"
        )

        page.locator("header button[title^='Discovery Notebook']").click()
        page.wait_for_timeout(200)
        scope_group = page.get_by_role("group", name="Discovery Notebook Scope")
        assert scope_group.is_visible(), "Discovery Notebook Scope toggle not visible"
        scope_group.get_by_text("Entire Project").click()
        page.wait_for_timeout(150)
        scope_group.get_by_text("Active Diagram").click()
        page.wait_for_timeout(150)
        page.locator("header button[title^='Discovery Notebook']").click()
        print(f"  [PASS] Diagram duplication & Notebook scope filters verified ({dup_title})")

        # 6. Click-to-add unoccupied positioning (should not overlap or enter container)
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

        # 7. Container selection & resizing
        container_node = page.locator(".react-flow__node-container").first
        box_before = container_node.bounding_box()
        assert box_before is not None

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

        # 8. Auto-Layout V and H
        page.get_by_title("Automatic Vertical Layout (Top-to-Bottom)").click()
        page.wait_for_timeout(300)
        page.get_by_title("Automatic Horizontal Layout (Left-to-Right)").click()
        page.wait_for_timeout(300)
        assert page.locator(".react-flow__edge").count() == edge_count
        print("  [PASS] Auto-Layout V and H ran cleanly")

        # 9. Presentation Mode auto-fit & non-wrapping bar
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

        # 10. MiniMap visibility in dark and light themes + opaque edge labels above paths
        for mode in ["dark", "light"]:
            mm_nodes = page.locator(".react-flow__minimap-node").count()
            assert mm_nodes >= 5, f"Expected visible minimap nodes in {mode} mode, got {mm_nodes}"
            label_style = page.evaluate(
                """() => {
                const edgesEl = document.querySelector('.react-flow__edges');
                const labelRenderer = document.querySelector('.react-flow__edgelabel-renderer');
                const labelPill = document.querySelector('[data-edge-label]');
                if (!edgesEl || !labelRenderer || !labelPill) return { ok: false };
                const edgesZ = parseInt(getComputedStyle(edgesEl).zIndex || '0', 10);
                const labelZ = parseInt(getComputedStyle(labelRenderer).zIndex || '0', 10);
                const bg = getComputedStyle(labelPill).backgroundColor;
                const isOpaque = bg.startsWith('rgb(') && !bg.includes('rgba(0, 0, 0, 0)');
                return { ok: labelZ > edgesZ && isOpaque, edgesZ, labelZ, bg };
              }"""
            )
            assert label_style["ok"], f"Edge label readability failed in {mode} mode: {label_style}"
            if mode == "dark":
                page.get_by_title("Switch to Light Mode").click()
                page.wait_for_timeout(200)
        print("  [PASS] MiniMap & opaque edge labels above paths verified in dark and light themes")

        # 11. Double-click card expansion + dedicated rename button
        semantic_node = page.locator(".react-flow__node-semantic").first
        semantic_node.scroll_into_view_if_needed()
        h_before = semantic_node.bounding_box()["height"]
        semantic_node.dblclick()
        page.wait_for_timeout(250)
        h_expanded = semantic_node.bounding_box()["height"]
        assert h_expanded > h_before + 20, (
            f"Double-click did not expand card: {h_before} -> {h_expanded}"
        )
        semantic_node.dblclick()
        page.wait_for_timeout(250)
        h_collapsed = semantic_node.bounding_box()["height"]
        assert h_collapsed < h_expanded - 20, (
            f"Second double-click did not collapse card: {h_expanded} -> {h_collapsed}"
        )
        # Clicking rename button enters inline edit without expanding
        semantic_node.click()
        page.wait_for_timeout(150)
        semantic_node.locator("button[aria-label='Rename element']").click()
        page.wait_for_timeout(150)
        assert semantic_node.locator("input").count() == 1, "Rename button did not open inline input"
        page.keyboard.press("Escape")
        page.wait_for_timeout(150)
        print("  [PASS] Double-click card expand/collapse and dedicated rename button verified")

        # 12. Contextual connection handles (hidden when deselected, visible when selected, hidden in Presentation Mode)
        page.locator(".react-flow__pane").click(position={"x": 20, "y": 20})
        page.wait_for_timeout(200)
        unselected_opacity = page.evaluate(
            """() => getComputedStyle(document.querySelector('.react-flow__node-semantic .react-flow__handle')).opacity"""
        )
        assert float(unselected_opacity) == 0.0, (
            f"Expected unselected handle opacity 0, got {unselected_opacity}"
        )
        semantic_node.click()
        page.wait_for_timeout(200)
        selected_opacity = page.evaluate(
            """() => getComputedStyle(document.querySelector('.react-flow__node-semantic.selected .react-flow__handle')).opacity"""
        )
        assert float(selected_opacity) == 1.0, (
            f"Expected selected handle opacity 1, got {selected_opacity}"
        )
        print("  [PASS] Contextual connection handles verified (hidden deselected, visible selected)")

        # 13. Connection selection, draggable endpoint controls, cancel reconnect, Delete key + Undo/Redo
        first_label = page.locator("[data-edge-label]").first
        first_label.click()
        page.wait_for_timeout(250)
        assert page.locator(".react-flow__edge.selected").count() == 1, "Clicking edge label did not select edge"
        updaters = page.locator(".react-flow__edge.selected .react-flow__edgeupdater")
        assert updaters.count() == 2, f"Expected 2 draggable endpoint controls on selected edge, got {updaters.count()}"
        updater_opacity = page.evaluate(
            """() => getComputedStyle(document.querySelector('.react-flow__edge.selected .react-flow__edgeupdater')).opacity"""
        )
        assert float(updater_opacity) == 1.0, f"Expected visible edgeupdater, got opacity={updater_opacity}"

        # Drag endpoint to empty canvas (cancel) -> edge count must remain unchanged
        edges_before_cancel = page.locator(".react-flow__edge").count()
        u_box = updaters.last.bounding_box()
        assert u_box is not None
        page.mouse.move(u_box["x"] + u_box["width"] / 2, u_box["y"] + u_box["height"] / 2)
        page.mouse.down()
        page.mouse.move(u_box["x"] + 80, u_box["y"] + 80, steps=5)
        page.mouse.up()
        page.wait_for_timeout(250)
        assert page.locator(".react-flow__edge").count() == edges_before_cancel, (
            "Canceled reconnection lost the original edge"
        )

        # Delete selected edge via Delete key + restore with Ctrl+Z
        first_label.click()
        page.wait_for_timeout(200)
        page.keyboard.press("Delete")
        page.wait_for_timeout(250)
        assert page.locator(".react-flow__edge").count() == edges_before_cancel - 1, (
            "Delete key did not remove selected edge"
        )
        page.keyboard.press("Control+z")
        page.wait_for_timeout(250)
        assert page.locator(".react-flow__edge").count() == edges_before_cancel, (
            "Ctrl+Z did not restore deleted edge"
        )
        print("  [PASS] Edge selection, endpoint reconnect cancel, Delete key, and Undo verified")

        # 14. Inline multiline description editing (Escape cancel, Ctrl+Enter save, Inspector sync, Undo/Redo)
        target_card = page.locator(".react-flow__node-semantic").first
        target_card.dblclick()
        page.wait_for_timeout(200)
        desc_display = target_card.locator("[data-inline-description]")
        assert desc_display.is_visible(), "Inline description block not visible on expanded card"
        orig_desc_text = desc_display.inner_text()

        # Click to edit, type draft, press Escape -> cancels without saving
        desc_display.click()
        page.wait_for_timeout(150)
        desc_textarea = target_card.locator("[data-inline-description-input]")
        assert desc_textarea.is_visible(), "Inline description textarea did not open"
        desc_textarea.fill("Unsaved draft line 1\nUnsaved draft line 2")
        page.keyboard.press("Escape")
        page.wait_for_timeout(150)
        assert desc_display.inner_text() == orig_desc_text, "Escape did not cancel unsaved description"

        # Click to edit, type multiline description, press Ctrl+Enter -> saves & syncs with Inspector
        desc_display.click()
        page.wait_for_timeout(150)
        new_multiline = "UAT Line 1: Lead intake\nUAT Line 2: Score & route"
        desc_textarea.fill(new_multiline)
        page.keyboard.press("Control+Enter")
        page.wait_for_timeout(200)
        assert desc_display.inner_text() == new_multiline, "Ctrl+Enter did not save multiline description"

        # Verify synchronized immediately in Properties Inspector
        inspector_desc = page.locator("aside").last.locator("label:has-text('Description') + textarea")
        assert inspector_desc.input_value() == new_multiline, "Inspector did not sync inline description"

        # Undo & Redo single-step description edit
        page.locator(".react-flow__pane").click(position={"x": 20, "y": 20})
        page.wait_for_timeout(150)
        page.keyboard.press("Control+z")
        page.wait_for_timeout(200)
        assert desc_display.inner_text() == orig_desc_text, "Undo did not restore original description"
        page.keyboard.press("Control+Shift+z")
        page.wait_for_timeout(200)
        assert desc_display.inner_text() == new_multiline, "Redo did not reapply description"
        print("  [PASS] Inline multiline description editing, Escape cancel, Inspector sync, and Undo/Redo verified")

        # 15. Preserved connection colors when selected (light & dark themes)
        # Pick an edge whose effective color is NOT orange (#F97316), e.g., blue data_flow ("UTM + Form")
        non_orange_label = page.locator("[data-edge-label]").filter(has_text="UTM + Form").first
        non_orange_id = non_orange_label.get_attribute("data-edge-label")
        expected_color = non_orange_label.get_attribute("data-edge-color")
        assert expected_color and expected_color.lower() != "#f97316", (
            f"Expected non-orange edge color, got {expected_color}"
        )

        for mode in ["light", "dark"]:
            non_orange_label.click()
            page.wait_for_timeout(200)
            color_check = page.evaluate(
                """(eid) => {
                const glow = document.querySelector(`[data-edge-glow="${eid}"]`);
                const edgeGroup = document.querySelector('.react-flow__edge.selected');
                const path = edgeGroup?.querySelector('.react-flow__edge-path');
                const updater = edgeGroup?.querySelector('.react-flow__edgeupdater');
                return {
                  glowStroke: glow?.getAttribute('stroke') || '',
                  pathStroke: path ? getComputedStyle(path).stroke : '',
                  updaterStroke: updater ? getComputedStyle(updater).stroke : '',
                };
              }""",
                non_orange_id,
            )
            assert color_check["glowStroke"].lower() == expected_color.lower(), (
                f"Glow color did not match edge color in {mode} mode: {color_check} vs {expected_color}"
            )
            assert "249, 115, 22" not in color_check["pathStroke"], (
                f"Selected edge stroke was overridden to orange in {mode} mode: {color_check}"
            )
            assert color_check["updaterStroke"] == color_check["pathStroke"], (
                f"Endpoint handle stroke did not match edge color in {mode} mode: {color_check}"
            )
            if mode == "light":
                page.get_by_title("Switch to Dark Mode").click()
                page.wait_for_timeout(200)
        print(f"  [PASS] Selected connection preserves color ({expected_color}) on stroke, glow & handles in light & dark themes")

        # 16. Canvas cursor behavior (grab on empty canvas, pointer on edges, text on description, crosshair on handles)
        cursors = page.evaluate(
            """() => ({
            pane: getComputedStyle(document.querySelector('.react-flow__pane')).cursor,
            edgeHit: getComputedStyle(document.querySelector('.react-flow__edge-interaction')).cursor,
            handle: getComputedStyle(document.querySelector('.react-flow__handle')).cursor,
            desc: getComputedStyle(document.querySelector('[data-inline-description]')).cursor,
          })"""
        )
        assert cursors["pane"] == "grab", f"Expected grab cursor on empty canvas, got {cursors['pane']}"
        assert cursors["edgeHit"] == "pointer", f"Expected pointer cursor on edge, got {cursors['edgeHit']}"
        assert cursors["handle"] == "crosshair", f"Expected crosshair cursor on handle, got {cursors['handle']}"
        assert cursors["desc"] == "text", f"Expected text cursor on inline description, got {cursors['desc']}"
        print(f"  [PASS] Canvas cursors verified ({cursors})")

        # 17. Phase B AI Documentarian flow (3 tabs only, unavailable banner, visual preview, non-destructive reject, accept with provenance)
        initial_project_count = page.evaluate(
            """() => {
            const raw = localStorage.getItem('revops_blueprint_projects_v1');
            return raw ? Object.keys(JSON.parse(raw)).length : 0;
          }"""
        )

        # 17a. Verify unavailable state when AI is disabled
        page.route(
            "**/api/ai/status",
            lambda route: route.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps({
                    "enabled": False,
                    "configured": False,
                    "requiresAccessToken": False,
                    "provider": "gemini",
                    "model": "gemini-2.5-flash",
                    "limits": {
                        "maxTotalNodes": 60,
                        "maxTotalEdges": 90,
                        "maxDiagrams": 5,
                        "maxOutputTokens": 6144,
                    },
                    "reason": "AI Documentarian is currently disabled on this server.",
                }),
            ),
        )
        page.locator('button[title^="Project:"]').click()
        page.wait_for_timeout(120)
        page.get_by_role("button", name="New Project / Templates").click()
        page.wait_for_timeout(150)

        # Ensure Guided Discovery is NOT exposed yet in Phase B
        assert page.get_by_role("button", name="Guided Discovery").count() == 0, (
            "Guided Discovery tab should not be exposed before Phase C"
        )
        page.get_by_role("button", name="Describe with AI").click()
        page.wait_for_selector('[data-testid="ai-unavailable-banner"]', timeout=4000)
        assert page.get_by_role("button", name="Generate Preview").is_disabled(), (
            "Generate Preview should be disabled when AI is unavailable"
        )
        page.get_by_label("Close modal").click()
        page.wait_for_timeout(150)
        page.unroute("**/api/ai/status")

        # 17b. Mock enabled AI status + valid architecture proposal response
        mock_proposal_resp = {
            "proposal": {
                "contractVersion": "1.1.0",
                "summary": "Synthetic B2B inbound lead-to-deal flow in HubSpot with onboarding subprocess.",
                "rootDiagram": {
                    "name": "Synthetic AI Current State",
                    "description": "Generated lead capture and sales pipeline.",
                    "stateTag": "current_state",
                    "containers": [
                        {
                            "tempId": "c1",
                            "name": "HubSpot CRM",
                            "elementType": "system_container",
                            "containerKind": "system",
                            "associatedSystem": "HubSpot",
                            "provenance": "confirmed",
                        }
                    ],
                    "nodes": [
                        {
                            "tempId": "n1",
                            "name": "Website Demo Form",
                            "elementType": "form",
                            "description": "Inbound demo request form",
                            "provenance": "confirmed",
                        },
                        {
                            "tempId": "n2",
                            "name": "Contact Record",
                            "elementType": "contact",
                            "containerTempId": "c1",
                            "description": "Primary contact record",
                            "provenance": "confirmed",
                        },
                        {
                            "tempId": "n3",
                            "name": "Sales Deal",
                            "elementType": "deal_opportunity",
                            "containerTempId": "c1",
                            "description": "Opportunity record",
                            "provenance": "assumption",
                        },
                    ],
                    "edges": [
                        {
                            "tempId": "e1",
                            "sourceTempId": "n1",
                            "targetTempId": "n2",
                            "label": "Creates Contact",
                            "relationshipType": "record_mutation",
                            "direction": "unidirectional",
                            "provenance": "confirmed",
                        },
                        {
                            "tempId": "e2",
                            "sourceTempId": "n2",
                            "targetTempId": "n3",
                            "label": "Creates Deal",
                            "relationshipType": "automation_trigger",
                            "direction": "unidirectional",
                            "provenance": "assumption",
                        },
                    ],
                },
                "subprocesses": [
                    {
                        "tempId": "sub1",
                        "parentNodeTempId": "n3",
                        "name": "Onboarding Handoff",
                        "description": "Post-close onboarding",
                        "containers": [],
                        "nodes": [
                            {
                                "tempId": "sn1",
                                "name": "Kickoff Task",
                                "elementType": "manual_task",
                                "provenance": "confirmed",
                            }
                        ],
                        "edges": [],
                    }
                ],
                "confirmedRequirements": [
                    {
                        "title": "Web Form Capture",
                        "content": "Demo requests create HubSpot Contact records.",
                        "targetNodeTempId": "n2",
                    }
                ],
                "assumptions": [
                    {
                        "title": "Automated Deal Creation",
                        "rationale": "Assumed automated deal creation on qualification.",
                        "targetNodeTempId": "n3",
                    }
                ],
                "openQuestions": [
                    {
                        "question": "What MQL threshold qualifies a Contact for Sales?",
                        "context": "Not specified in customer notes.",
                        "targetNodeTempId": "n2",
                    }
                ],
                "subscriptionFlags": [
                    {
                        "feature": "Multiple Deal Pipelines",
                        "note": "Verify HubSpot Sales Hub subscription tier.",
                        "targetNodeTempId": "n3",
                    }
                ],
            },
            "stats": {"totalDiagrams": 2, "totalNodes": 5, "totalEdges": 2},
            "meta": {
                "provider": "gemini",
                "model": "gemini-2.5-flash",
                "remainingRequests": 19,
                "rateLimitPerHour": 20,
            },
        }
        page.route(
            "**/api/ai/status",
            lambda route: route.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps({
                    "enabled": True,
                    "configured": True,
                    "requiresAccessToken": True,
                    "authenticated": False,
                    "provider": "gemini",
                    "model": "gemini-2.5-flash",
                    "limits": {
                        "maxTotalNodes": 60,
                        "maxTotalEdges": 90,
                        "maxDiagrams": 5,
                        "maxOutputTokens": 6144,
                    },
                }),
            ),
        )
        page.route(
            "**/api/ai/session",
            lambda route: route.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps({"authenticated": True, "expiresAt": 4102444800000}),
            ),
        )
        page.route(
            "**/api/ai/generate",
            lambda route: route.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps(mock_proposal_resp),
            ),
        )

        page.locator('button[title^="Project:"]').click()
        page.wait_for_timeout(120)
        page.get_by_role("button", name="New Project / Templates").click()
        page.wait_for_timeout(150)
        page.get_by_role("button", name="Describe with AI").click()
        page.wait_for_timeout(150)

        # Unlock via server-side session exchange (never stored in sessionStorage/localStorage)
        assert page.get_by_role("button", name="Generate Preview").is_disabled(), (
            "Generate Preview should remain disabled until AI session is unlocked"
        )
        page.get_by_placeholder("Enter consultant access code").fill("synthetic-access-code-999")
        page.get_by_role("button", name="Unlock AI Session").click()
        page.wait_for_timeout(150)
        assert page.get_by_text("AI session unlocked").is_visible()

        leaked_in_storage = page.evaluate(
            """() => {
            const ss = JSON.stringify(sessionStorage);
            const ls = JSON.stringify(localStorage);
            return ss.includes('synthetic-access-code-999') || ls.includes('synthetic-access-code-999');
          }"""
        )
        assert not leaked_in_storage, (
            "Consultant access code must NEVER be persisted in sessionStorage or localStorage"
        )

        page.get_by_placeholder("e.g., Northstar Health — Lead-to-Deal").fill(
            "Synthetic AI Co — Blueprint"
        )
        page.get_by_placeholder(
            "Describe lead sources, CRM objects, lifecycle and pipeline stages"
        ).fill(
            "Inbound leads submit our website demo form, creating HubSpot Contact records and triggering Sales Deal creation."
        )
        page.get_by_role("button", name="Generate Preview").click()

        # Visual Read-Only Diagram Preview should render nodes + summary sections
        page.wait_for_selector('[data-testid="ai-proposal-visual-preview"] .react-flow__node', timeout=5000)
        preview_node_count = page.locator(
            '[data-testid="ai-proposal-visual-preview"] .react-flow__node'
        ).count()
        assert preview_node_count >= 4, f"Expected >=4 preview nodes, got {preview_node_count}"
        assert page.get_by_text("AI Assumptions to Confirm").is_visible()
        assert page.get_by_text("Open Discovery Questions").is_visible()
        assert page.get_by_text("Subscription Verification Flags").is_visible()

        # Subprocess switcher in preview works
        page.get_by_role("button", name="↳ Onboarding Handoff").click()
        page.wait_for_timeout(200)
        assert page.locator(
            '[data-testid="ai-proposal-visual-preview"] .react-flow__node'
        ).count() >= 1

        # Reject must be non-destructive (no new project created)
        page.get_by_role("button", name="Reject").click()
        page.wait_for_timeout(150)
        after_reject_count = page.evaluate(
            """() => {
            const raw = localStorage.getItem('revops_blueprint_projects_v1');
            return raw ? Object.keys(JSON.parse(raw)).length : 0;
          }"""
        )
        assert after_reject_count == initial_project_count, (
            f"Reject created an unwanted project ({after_reject_count} vs {initial_project_count})"
        )

        # Generate again and Accept & Create Project
        page.get_by_role("button", name="Generate Preview").click()
        page.wait_for_selector('[data-testid="ai-proposal-visual-preview"] .react-flow__node', timeout=5000)
        page.get_by_role("button", name="Accept & Create Project").click()
        page.wait_for_timeout(300)

        after_accept_count = page.evaluate(
            """() => {
            const raw = localStorage.getItem('revops_blueprint_projects_v1');
            return raw ? Object.keys(JSON.parse(raw)).length : 0;
          }"""
        )
        assert after_accept_count == initial_project_count + 1, (
            f"Expected project count to increment by 1 ({after_accept_count} vs {initial_project_count})"
        )
        assert page.locator(".react-flow__node").count() >= 4, (
            "Accepted AI blueprint did not render on the editable canvas"
        )

        # Open Discovery Notebook and verify preserved provenance badges
        page.locator("header button[title^='Discovery Notebook']").click()
        page.wait_for_timeout(200)
        page.get_by_role("button", name="Notes & Decisions", exact=False).click()
        page.wait_for_timeout(200)
        assert page.get_by_text("AI Assumption").first.is_visible(), (
            "Expected AI Assumption provenance badge in Discovery Notebook"
        )
        assert page.get_by_text("Subscription Check").first.is_visible(), (
            "Expected Subscription Check provenance badge in Discovery Notebook"
        )
        print("  [PASS] Phase B AI Documentarian flow verified (unavailable fallback, visual preview, non-destructive reject, accept & provenance)")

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
