import test from "node:test";
import assert from "node:assert/strict";
import { isValidImage, MAX_IMAGE_CHARS } from "../public/js/question-image.js";
import { buildQuestionFile, parseQuestionFile, toRound } from "../public/js/question-file.js";

const PIXEL = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/";

test("그림 형식 검사", () => {
    assert.equal(isValidImage(PIXEL), true);
    assert.equal(isValidImage(""), false);
    assert.equal(isValidImage(null), false);
    assert.equal(isValidImage("https://example.com/a.png"), false);
    assert.equal(isValidImage("data:image/svg+xml;base64,PHN2Zz4="), false);
    assert.equal(isValidImage("data:text/html;base64,PGI+"), false);
    assert.equal(isValidImage('data:image/png;base64,AAAA" onerror="x'), false);
    assert.equal(isValidImage(`data:image/png;base64,${"A".repeat(MAX_IMAGE_CHARS)}`), false);
});

function sample(image) {
    return buildQuestionFile({
        title: "그림 테스트",
        settings: { timeLimitSec: 15, maxPoints: 1000 },
        items: [{ type: "ox", prompt: "그림 속 동물은 고양이다.", key: { choice: "O" }, image }]
    });
}

test("그림이 파일을 거쳐 문항에 실린다", () => {
    const text = JSON.stringify(sample(PIXEL));
    const parsed = parseQuestionFile(text);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.file.questions[0].image, PIXEL);
    const round = toRound(parsed.file);
    assert.equal(round.questions[0].image, PIXEL);
    assert.equal("image" in round.answerKeys.f1, false);
});

test("그림이 없으면 그림 필드도 없다", () => {
    const parsed = parseQuestionFile(JSON.stringify(sample("")));
    assert.equal(parsed.ok, true);
    assert.equal("image" in parsed.file.questions[0], false);
    assert.equal(toRound(parsed.file).questions[0].image, "");
});

test("잘못된 그림은 파일 검사에서 막힌다", () => {
    const parsed = parseQuestionFile(JSON.stringify(sample("https://evil.example/a.png")));
    assert.equal(parsed.ok, false);
    assert.match(parsed.errors.join("\n"), /그림/);
});
