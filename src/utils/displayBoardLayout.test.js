import assert from "node:assert/strict";
import test from "node:test";
import { getDisplayBoardLayout } from "./displayBoardLayout.js";

test("display board fits common TV viewports, high zoom, and portrait windows", () => {
  const viewports = [[3840, 2160], [1920, 1080], [1280, 720], [960, 540], [640, 360], [375, 667]];
  for (const [width, height] of viewports) {
    for (const contentHeight of [680, 950, 1700]) {
      const layout = getDisplayBoardLayout(width, height, 15, contentHeight);
      assert.ok(layout.scale > 0);
      assert.ok(layout.left + layout.width * layout.scale <= width + 0.01);
      assert.ok(contentHeight * layout.scale <= height + 0.01);
    }
  }
  assert.equal(getDisplayBoardLayout(1920, 1080, 15, 950).columns,
    getDisplayBoardLayout(960, 540, 15, 950).columns);
  assert.ok(getDisplayBoardLayout(375, 667, 15, 1700).columns < 5);
});
