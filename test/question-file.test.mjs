import assert from "node:assert/strict";
import test from "node:test";
import { LIMITS, buildQuestionFile, parseQuestionFile, toRound } from "../public/js/question-file.js";

const sample = () => buildQuestionFile({
    title: "역사 골든벨",
    settings: { timeLimitSec: 20, maxPoints: 500 },
    items: [
        { type: "choice", prompt: "훈민정음을 만든 왕은?", choices: ["태조", "세종", "정조", "영조", "성종"], key: { choice: 2 }, explanation: "세종대왕" },
        { type: "ox", prompt: "거북선은 이순신이 만들었다.", key: { choice: "O" } },
        { type: "short", prompt: "임진왜란 해는?", key: { text: "1592", accept: ["1592년"] } }
    ]
});
const run = (file) => parseQuestionFile(JSON.stringify(file));

test("내보낸 파일은 다시 읽으면 통과한다", () => {
    const result = run(sample());
    assert.equal(result.ok, true, result.errors.join(" / "));
    assert.equal(result.file.questions.length, 3);
});

test("정답 번호가 보기 범위를 벗어나면 막는다", () => {
    const file = sample();
    file.questions[0].answer = { choice: "6" };
    const result = run(file);
    assert.equal(result.ok, false);
    assert.match(result.errors[0], /1번 문항.*정답 번호/);
});

test("보기가 1개이거나 6개면 막는다", () => {
    const one = sample();
    one.questions[0].choices = ["가"];
    assert.equal(run(one).ok, false);
    const six = sample();
    six.questions[0].choices = ["1", "2", "3", "4", "5", "6"];
    assert.equal(run(six).ok, false);
});

test("보기가 빈 칸이면 막는다", () => {
    const file = sample();
    file.questions[0].choices[2] = " ";
    assert.equal(run(file).ok, false);
});

test("OX 정답은 O 또는 X만 허용한다", () => {
    const file = sample();
    file.questions[1].answer = { choice: "예" };
    assert.equal(run(file).ok, false);
});

test("단답 정답이 비어 있으면 막는다", () => {
    const file = sample();
    file.questions[2].answer = { text: "  ", accept: [] };
    assert.equal(run(file).ok, false);
});

test("문항 수 × 최대 점수가 방 점수 상한을 넘으면 막는다", () => {
    const file = sample();
    file.settings.maxPoints = 1000;
    file.questions = Array.from({ length: 11 }, () => file.questions[1]);
    const result = run(file);
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((message) => message.includes(String(LIMITS.totalPoints))));
});

test("제한 시간과 최대 점수 범위를 검사한다", () => {
    const fast = sample();
    fast.settings.timeLimitSec = 1;
    assert.equal(run(fast).ok, false);
    const low = sample();
    low.settings.maxPoints = 50;
    assert.equal(run(low).ok, false);
});

test("다른 형식의 파일이나 깨진 JSON은 막는다", () => {
    assert.equal(parseQuestionFile("{").ok, false);
    assert.equal(parseQuestionFile("[]").ok, false);
    assert.equal(parseQuestionFile(JSON.stringify({ format: "x" })).ok, false);
    assert.equal(parseQuestionFile("").ok, false);
});

test("파일이 너무 크면 막는다", () => {
    assert.equal(parseQuestionFile("a".repeat(LIMITS.maxBytes + 1)).ok, false);
});

test("호스트용 문제와 정답표로 바꾼다", () => {
    const { questions, answerKeys } = toRound(run(sample()).file);
    assert.equal(questions[0].id, "f1");
    assert.equal(questions[0].points, 500);
    assert.equal(questions[0].timeLimitSec, 20);
    assert.equal(questions[0].score, "fastest");
    assert.equal(questions[0].elimination, false);
    assert.deepEqual(answerKeys.f1, { choice: "2" });
    assert.deepEqual(answerKeys.f3, { text: "1592", accept: ["1592년"] });
    // 정답은 문제 객체에 들어가지 않는다.
    assert.equal("answer" in questions[0], false);
});
