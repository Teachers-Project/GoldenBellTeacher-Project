import test from "node:test";
import assert from "node:assert/strict";
import { PRESETS, presetSettings } from "../public/js/presets.js";

test("모든 프리셋이 화면에 적용 가능한 값이다", () => {
    for (const preset of PRESETS) {
        const settings = presetSettings(preset.id);
        assert.ok(settings, preset.id);
        assert.ok([10, 15, 20, 30, 45, 60, 90].includes(settings.timeLimitSec), `${preset.id} 시간은 선택지에 있어야 한다`);
    }
});

test("없는 프리셋은 null", () => {
    assert.equal(presetSettings("nope"), null);
});

test("프리셋 id는 겹치지 않는다", () => {
    assert.equal(new Set(PRESETS.map((preset) => preset.id)).size, PRESETS.length);
});
