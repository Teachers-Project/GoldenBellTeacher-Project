// 추가 문제 은행을 만든다.
//   node docs/formats/build-extra-banks.mjs
// 결과
//   public/data/more-round.json    교사용·학생용 추가 문제(정답 없음)
//   public/data/school-round.json  중고등 교과 문제(정답 없음)
//   public/data/missions.json      룰렛 미션(추가분 합침)
//   docs/formats/more-answers.json, docs/formats/school-answers.json  정답(사이트에 올리지 않음, seed.html로 Firestore에 넣음)
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as more from "./banks/more.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");

const INITIALS = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";

// 한글 낱말을 초성으로 바꾼다. 한글이 아닌 글자는 그대로 둔다.
export function toChosung(text) {
    return [...String(text)].map((char) => {
        const code = char.charCodeAt(0) - 0xac00;
        if (code < 0 || code > 11171) {
            return char;
        }
        return INITIALS[Math.floor(code / 588)];
    }).join("");
}

const RULES = {
    goldenbell: { timeLimitSec: 20, points: 100, elimination: true, reviveCount: 1 },
    speed: { timeLimitSec: 15, points: 1000, speedBonus: true },
    chosung: { timeLimitSec: 20, points: 1000, speedBonus: true },
    estimate: { timeLimitSec: 20, points: 100 },
    balance: { timeLimitSec: 20, points: 100 }
};

const problems = [];
function check(condition, message) {
    if (!condition) {
        problems.push(message);
    }
}

function chosungQuestion(id, [answer, hint, ...accept], extra) {
    return {
        question: {
            id,
            mode: "chosung",
            type: "short",
            input: "text",
            score: "fastest",
            prompt: `${toChosung(answer)} — ${hint}`,
            ...extra
        },
        key: { text: answer, ...(accept.length ? { accept } : {}) }
    };
}

function predictQuestion(id, [prompt, first, second], extra) {
    return {
        question: { id, mode: "balance", type: "choice", input: "choice", score: "predict", prompt, choices: [first, second], ...extra },
        key: null
    };
}

function bundle(id, mode, title, items, extra = {}) {
    return { id, mode, title, questionIds: items.map((item) => item.question.id), rules: RULES[mode], ...extra };
}

function writeBank(fileName, answerName, bundles, items) {
    const questions = items.map((item) => item.question);
    const answers = {};
    items.forEach((item) => {
        if (item.key) {
            answers[item.question.id] = item.key;
        }
    });
    writeFileSync(join(root, "public", "data", fileName), `${JSON.stringify({ bundles, questions }, null, 2)}\n`);
    writeFileSync(join(here, answerName), `${JSON.stringify(answers, null, 2)}\n`);
    return { questions: questions.length, answers: Object.keys(answers).length, bundles: bundles.length };
}

// ---------- 교사용·학생용 추가분 ----------
const moreItems = [];
const moreBundles = [];
{
    const tc = more.teacherChosung.map((row, index) => chosungQuestion(`tc${String(index + 1).padStart(2, "0")}`, row, {}));
    const gc = more.studentChosung.map((row, index) => chosungQuestion(`gc${String(index + 1).padStart(2, "0")}`, row, {}));
    const tp = more.teacherPredict.map((row, index) => predictQuestion(`tp${String(index + 1).padStart(2, "0")}`, row, {}));
    const sp = more.studentPredict.map((row, index) => predictQuestion(`sp${String(index + 1).padStart(2, "0")}`, row, {}));
    moreItems.push(...tc, ...gc, ...tp, ...sp);
    moreBundles.push(
        bundle("more-tcho", "chosung", "학교 용어 초성", tc, { audience: "teacher" }),
        bundle("more-gcho", "chosung", "사자성어 초성", gc, { audience: "student" }),
        bundle("more-tpred", "balance", "교무실 밸런스 예측", tp, { audience: "teacher" }),
        bundle("more-spred", "balance", "밸런스 예측", sp, { audience: "student" })
    );
    more.assignLists.forEach((list) => {
        moreBundles.push({ id: list.id, mode: "assign", title: list.title, kind: list.kind, audience: list.audience, items: list.items, questionIds: [] });
        list.items.forEach((text) => check(text.length <= 80, `assign item too long: ${text}`));
    });
}

// ---------- 중고등 교과 ----------
const schoolItems = [];
const schoolBundles = [];
const subjectDir = join(here, "banks", "school");
const subjectFiles = readdirSync(subjectDir).filter((name) => name.endsWith(".mjs")).sort();
const seenCodes = new Set();
for (const name of subjectFiles) {
    const { default: bank } = await import(pathToFileURL(join(subjectDir, name)).href);
    const base = { subject: bank.subject };
    check(!seenCodes.has(bank.code), `duplicate subject code ${bank.code}`);
    seenCodes.add(bank.code);
    const pad = (number) => String(number).padStart(2, "0");

    const bell = (bank.bell || []).map(([prompt, choices, answer, explanation, tag, grade], index) => {
        const id = `${bank.code}-g${pad(index + 1)}`;
        check(Array.isArray(choices) && choices.length === 4, `${id} needs 4 choices`);
        check(new Set(choices).size === choices.length, `${id} has duplicate choices`);
        check(Number.isInteger(answer) && answer >= 1 && answer <= 4, `${id} answer must be 1-4`);
        return {
            question: { id, mode: "goldenbell", type: "choice", prompt, choices, ...base, grade: grade || "", conceptTag: tag || "", explanation: explanation || "" },
            key: { choice: String(answer), label: choices[answer - 1] }
        };
    });
    const ox = (bank.ox || []).map(([prompt, answer, explanation, tag, grade], index) => {
        const id = `${bank.code}-o${pad(index + 1)}`;
        check(answer === "O" || answer === "X", `${id} answer must be O or X`);
        return {
            question: { id, mode: "speed", type: "ox", prompt, ...base, grade: grade || "", conceptTag: tag || "", explanation: explanation || "" },
            key: { choice: answer }
        };
    });
    const cho = (bank.chosung || []).map((row, index) => chosungQuestion(`${bank.code}-c${pad(index + 1)}`, row, { ...base }));
    const est = (bank.estimate || []).map(([prompt, number, tolerance, explanation, tag], index) => {
        const id = `${bank.code}-e${pad(index + 1)}`;
        check(Number.isFinite(number), `${id} number missing`);
        return {
            question: { id, mode: "estimate", type: "number", input: "number", score: "closest", prompt, tolerance: tolerance || 0, ...base, conceptTag: tag || "", explanation: explanation || "" },
            key: { number }
        };
    });
    const bal = (bank.balance || []).map((row, index) => predictQuestion(`${bank.code}-b${pad(index + 1)}`, row, { ...base }));

    schoolItems.push(...bell, ...ox, ...cho, ...est, ...bal);
    // 학교급. 지정이 없으면 중학교. 예체능·기술가정처럼 양쪽에 보일 과목은 ["middle", "high"].
    const levels = Array.isArray(bank.levels) && bank.levels.length ? bank.levels : ["middle"];
    levels.forEach((level) => check(["middle", "high"].includes(level), `${bank.code} unknown level ${level}`));
    const extra = { audience: "school", subject: bank.subject, levels };
    if (bell.length) schoolBundles.push(bundle(`${bank.code}-bell`, "goldenbell", "골든벨", bell, extra));
    if (ox.length) schoolBundles.push(bundle(`${bank.code}-ox`, "speed", "OX 속도", ox, extra));
    if (cho.length) schoolBundles.push(bundle(`${bank.code}-cho`, "chosung", "개념 초성", cho, extra));
    if (est.length) schoolBundles.push(bundle(`${bank.code}-est`, "estimate", "어림", est, extra));
    if (bal.length) schoolBundles.push(bundle(`${bank.code}-bal`, "balance", "토론 밸런스", bal, extra));
}

// ---------- 공통 검사 ----------
const existing = JSON.parse(readFileSync(join(root, "public", "data", "questions.json"), "utf8")).map((item) => item.id);
const easy = JSON.parse(readFileSync(join(root, "public", "data", "easy-round.json"), "utf8")).questions.map((item) => item.id);
const allIds = [...existing, ...easy, ...moreItems.map((item) => item.question.id), ...schoolItems.map((item) => item.question.id)];
const seen = new Set();
allIds.forEach((id) => {
    check(!seen.has(id), `duplicate id ${id}`);
    seen.add(id);
    // results 규칙이 questionId를 12자까지만 받는다.
    check(id.length <= 12, `id too long ${id}`);
});
[...moreItems, ...schoolItems].forEach(({ question }) => {
    check(question.prompt && question.prompt.length <= 200, `${question.id} prompt length`);
    (question.choices || []).forEach((choice) => check(String(choice).length <= 60, `${question.id} choice too long`));
});
[...moreItems, ...schoolItems].filter((item) => item.question.mode === "chosung").forEach(({ question, key }) => {
    check(key.text.length <= 40, `${question.id} answer longer than input limit`);
});

if (problems.length) {
    console.error(problems.join("\n"));
    process.exit(1);
}

// ---------- 쓰기 ----------
const moreStats = writeBank("more-round.json", "more-answers.json", moreBundles, moreItems);
const schoolStats = writeBank("school-round.json", "school-answers.json", schoolBundles, schoolItems);

const missionsPath = join(root, "public", "data", "missions.json");
const missions = JSON.parse(readFileSync(missionsPath, "utf8"));
const missionIds = new Set(missions.map((item) => item.id));
more.extraMissions.forEach(([id, mission, timeLimitSec]) => {
    if (!missionIds.has(id)) {
        missions.push({ id, mission, timeLimitSec });
    }
});
writeFileSync(missionsPath, `${JSON.stringify(missions, null, 2)}\n`);

const bySubject = {};
schoolBundles.forEach((item) => {
    const key = `${item.levels.join("+")} ${item.subject}`;
    bySubject[key] = (bySubject[key] || 0) + item.questionIds.length;
});
console.log("more", moreStats);
console.log("school", schoolStats, bySubject);
console.log("missions", missions.length);
