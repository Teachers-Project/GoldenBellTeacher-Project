import assert from "node:assert/strict";
import test from "node:test";
import { rankPlayers, summarizeRanking } from "../public/js/ranking.js";

const rows = [
    { id: "a", nickname: "하늘", points: 900 },
    { id: "b", nickname: "구름", points: 1200 },
    { id: "c", nickname: "바다", points: 900 },
    { id: "d", nickname: "나무", points: 300 },
    { id: "e", nickname: "별", points: 100 },
    { id: "f", nickname: "달", points: 50 },
    { id: "g", nickname: "해", points: 50 }
];

test("점수 높은 순으로 정렬하고 동점은 공동 순위로 센다", () => {
    const ranked = rankPlayers(rows);
    assert.deepEqual(ranked.map((row) => [row.nickname, row.rank]), [
        ["구름", 1], ["바다", 2], ["하늘", 2], ["나무", 4], ["별", 5], ["달", 6], ["해", 6]
    ]);
});

test("닉네임이 없는 참가자는 순위에서 뺀다", () => {
    assert.equal(rankPlayers([{ id: "x", nickname: "", points: 10 }, { id: "y", points: 5 }]).length, 0);
});

test("상위 5위까지만 올리고, 공동 5위는 함께 올린다", () => {
    const tied = [...rows, { id: "h", nickname: "숲", points: 100 }];
    const { rankTop } = summarizeRanking(tied);
    assert.deepEqual(rankTop.map((row) => row.nickname), ["구름", "바다", "하늘", "나무", "별", "숲"]);
    assert.ok(rankTop.every((row) => row.rank <= 5));
});

test("6위 이하도 본인 순위는 rankOf에서 찾는다", () => {
    const summary = summarizeRanking(rows);
    assert.equal(summary.rankTop.length, 5);
    assert.deepEqual(summary.rankOf.f, { rank: 6, points: 50 });
    assert.equal(summary.rankTotal, 7);
});

test("참가자가 없으면 빈 순위", () => {
    assert.deepEqual(summarizeRanking([]), { rankTop: [], rankOf: {}, rankTotal: 0 });
});
