import test from "node:test";
import assert from "node:assert/strict";
import { nextStreak, streakBonus } from "../public/js/round-flow.js";

test("연속 정답은 맞히면 늘고 틀리면 0", () => {
    assert.equal(nextStreak(0, true), 1);
    assert.equal(nextStreak(2, true), 3);
    assert.equal(nextStreak(5, false), 0);
    assert.equal(nextStreak(undefined, true), 1);
});

test("보너스는 3연속부터, 기본 점수의 10%씩 최대 3단계", () => {
    assert.equal(streakBonus(2, 1000), 0);
    assert.equal(streakBonus(3, 1000), 100);
    assert.equal(streakBonus(4, 1000), 200);
    assert.equal(streakBonus(5, 1000), 300);
    assert.equal(streakBonus(9, 1000), 300);
    assert.equal(streakBonus(3, 100), 10);
    assert.equal(streakBonus(3, 0), 0);
});
