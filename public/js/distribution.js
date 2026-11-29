// 결과 화면의 답 분포. 선택지(밸런스)·숫자(어림)·글자(초성) 답을 막대 한 줄씩으로 묶어 준다.
// 화면 그리기는 host.js가 하고, 여기서는 묶는 계산만 한다.
import { choiceLabel, matchesKey, normalizeAnswer } from "./round-flow.js";

const MAX_TEXT_ROWS = 6;
const MAX_BINS = 6;

function share(rows, total) {
    return rows.map((row) => ({ ...row, share: total ? row.count / total : 0 }));
}

function byChoice(question, answers, key) {
    const counts = new Map();
    const guesses = new Map();
    answers.forEach((answer) => {
        if (answer.choice) {
            counts.set(String(answer.choice), (counts.get(String(answer.choice)) || 0) + 1);
        }
        if (answer.predict) {
            guesses.set(String(answer.predict), (guesses.get(String(answer.predict)) || 0) + 1);
        }
    });
    const total = [...counts.values()].reduce((sum, count) => sum + count, 0);
    const rows = (question.choices || []).map((choice, index) => ({
        label: choiceLabel(choice, index),
        count: counts.get(String(index + 1)) || 0,
        guessed: guesses.get(String(index + 1)) || 0,
        correct: Boolean(key?.choice) && key.choice === String(index + 1)
    }));
    return { total, rows: share(rows, total) };
}

function niceStep(span, parts) {
    const raw = span / parts;
    const power = 10 ** Math.floor(Math.log10(raw));
    const unit = [1, 2, 5, 10].find((candidate) => candidate * power >= raw) * power;
    return unit;
}

function byNumber(answers, key) {
    const values = answers.map((answer) => answer.number).filter((value) => Number.isFinite(Number(value)) && value !== null && value !== "").map(Number);
    if (values.length === 0) {
        return { total: 0, rows: [] };
    }
    const target = key?.number == null ? null : Number(key.number);
    const distinct = [...new Set(values)].sort((left, right) => left - right);
    if (distinct.length <= MAX_BINS) {
        const rows = distinct.map((value) => ({
            label: String(value),
            count: values.filter((item) => item === value).length,
            correct: target === value
        }));
        return { total: values.length, rows: share(rows, values.length) };
    }
    const low = Math.min(...distinct, target ?? Infinity);
    const high = Math.max(...distinct, target ?? -Infinity);
    const step = niceStep(high - low, MAX_BINS);
    const start = Math.floor(low / step) * step;
    const rows = [];
    for (let from = start; from <= high; from += step) {
        const to = from + step;
        const last = to > high;
        const inside = (value) => value >= from && (value < to || (last && value <= to));
        const count = values.filter(inside).length;
        const hasTarget = target != null && inside(target);
        if (count || hasTarget || rows.length) {
            rows.push({ label: `${from}~${to}`, count, correct: hasTarget });
        }
    }
    // 앞뒤의 빈 칸은 걷어 낸다. 가운데 빈 칸은 분포 모양이라 남긴다.
    while (rows.length && !rows[rows.length - 1].count && !rows[rows.length - 1].correct) {
        rows.pop();
    }
    return { total: values.length, rows: share(rows, values.length) };
}

// canPublish: 큰 화면에 그대로 띄워도 되는 글자인지 가리는 함수. 안 되는 답은 '그 외'로 센다.
function byText(answers, key, canPublish) {
    const groups = new Map();
    let hidden = 0;
    let total = 0;
    answers.forEach((answer) => {
        const text = typeof answer.text === "string" ? answer.text.trim() : "";
        if (!text) {
            return;
        }
        total += 1;
        if (!canPublish(text)) {
            hidden += 1;
            return;
        }
        const name = normalizeAnswer(text);
        const group = groups.get(name) || { label: text, count: 0, correct: matchesKey({ text }, key) };
        group.count += 1;
        groups.set(name, group);
    });
    const sorted = [...groups.values()].sort((left, right) => right.count - left.count);
    const shown = sorted.slice(0, MAX_TEXT_ROWS);
    const rest = sorted.slice(MAX_TEXT_ROWS).reduce((sum, group) => sum + group.count, 0) + hidden;
    const rows = shown.map((group) => ({ ...group }));
    if (rest) {
        rows.push({ label: "그 외", count: rest, correct: false, other: true });
    }
    return { total, rows: share(rows, total) };
}

// input: choice | number | text. 그 밖의 입력은 분포를 그리지 않는다.
export function distributionOf({ input, question, key, answers, canPublish = () => true }) {
    if (input === "choice") {
        return byChoice(question, answers, key);
    }
    if (input === "number") {
        return byNumber(answers, key);
    }
    if (input === "text") {
        return byText(answers, key, canPublish);
    }
    return { total: 0, rows: [] };
}
