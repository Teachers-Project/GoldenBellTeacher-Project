import test from "node:test";
import assert from "node:assert/strict";
import { distributionOf } from "../public/js/distribution.js";

test("선택지 분포는 보기마다 인원과 비율, 예상 수를 센다", () => {
    const answers = [{ choice: "1", predict: "1" }, { choice: "1", predict: "2" }, { choice: "2", predict: "1" }];
    const { total, rows } = distributionOf({ input: "choice", question: { choices: ["가", "나"] }, key: null, answers });
    assert.equal(total, 3);
    assert.deepEqual(rows.map((row) => row.count), [2, 1]);
    assert.deepEqual(rows.map((row) => row.guessed), [2, 1]);
    assert.equal(Math.round(rows[0].share * 100), 67);
});

test("숫자 답이 적으면 값마다, 많으면 구간으로 묶고 정답 구간을 표시", () => {
    const few = distributionOf({ input: "number", key: { number: 100 }, answers: [{ number: 100 }, { number: 90 }, { number: 100 }] });
    assert.deepEqual(few.rows.map((row) => [row.label, row.count, row.correct]), [["90", 1, false], ["100", 2, true]]);
    const many = distributionOf({ input: "number", key: { number: 100 }, answers: [10, 25, 40, 55, 70, 85, 99, 101, 130].map((number) => ({ number })) });
    assert.equal(many.total, 9);
    assert.equal(many.rows.reduce((sum, row) => sum + row.count, 0), 9);
    assert.equal(many.rows.filter((row) => row.correct).length, 1);
});

test("글자 답은 같은 답끼리 묶고, 공개 못 하는 답은 그 외로 센다", () => {
    const answers = [{ text: "사과" }, { text: " 사 과" }, { text: "배" }, { text: "욕설" }];
    const { total, rows } = distributionOf({ input: "text", key: { text: "사과" }, answers, canPublish: (text) => text !== "욕설" });
    assert.equal(total, 4);
    assert.deepEqual(rows.map((row) => [row.label, row.count]), [["사과", 2], ["배", 1], ["그 외", 1]]);
    assert.equal(rows[0].correct, true);
    assert.equal(rows.some((row) => row.label === "욕설"), false);
});

test("답이 없으면 비어 있다", () => {
    assert.equal(distributionOf({ input: "text", key: null, answers: [] }).rows.length, 0);
    assert.equal(distributionOf({ input: "number", key: null, answers: [] }).total, 0);
});

import { cleanTeamName, suggestTeamNames, teamLabel } from "../public/js/round-flow.js";

test("모둠 이름은 비었으면 번호로, 길면 10자로 자른다", () => {
    assert.equal(teamLabel({ 2: "번개" }, 2), "번개");
    assert.equal(teamLabel({ 2: "  " }, 2), "2모둠");
    assert.equal(teamLabel(undefined, 3), "3모둠");
    assert.equal(cleanTeamName("  아주아주아주아주 긴 모둠 이름  ").length, 10);
});

test("이름 추천은 겹치지 않게 모둠 수만큼", () => {
    const names = suggestTeamNames(8);
    assert.equal(names.length, 8);
    assert.equal(new Set(names).size, 8);
});
