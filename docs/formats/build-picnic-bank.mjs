import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { eventBundles } from "./event-questions.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const bank = JSON.parse(readFileSync(join(root, "docs", "formats", "picnic-bank.json"), "utf8"));
bank.bundles.push(...eventBundles);
const samples = JSON.parse(readFileSync(join(root, "public", "data", "questions.json"), "utf8"))
    .filter((question) => question.id.startsWith("q"));

const sampleKeys = {
    q1: { choice: "O" },
    q2: { choice: "1", label: "가정통신문" },
    q3: { text: "학교생활기록부" }
};

const publicQuestions = samples.map((question) => ({ ...question }));
const answerKey = { ...sampleKeys };
const bundles = [];
const seen = new Set(samples.map((question) => question.id));

for (const bundle of bank.bundles) {
    if (bundle.mode === "speed" && bundle.questions.length !== 4) {
        throw new Error(`${bundle.id} 속도 퀴즈는 4문제여야 합니다.`);
    }
    if (bundle.mode === "goldenbell" && (bundle.questions.length < 1 || bundle.questions.length > 50)) {
        throw new Error(`${bundle.id} 골든벨은 1문제에서 50문제까지입니다.`);
    }
    const questionIds = [];
    for (const question of bundle.questions) {
        if (seen.has(question.id) || question.id.length > 12) {
            throw new Error(`문제 번호가 겹치거나 깁니다: ${question.id}`);
        }
        seen.add(question.id);
        questionIds.push(question.id);
        const row = {
            id: question.id,
            mode: bundle.mode,
            type: question.type,
            prompt: question.prompt
        };
        const metaKeys = ["subject", "grade", "unit", "standard", "difficulty", "conceptTag", "explanation", "hints", "image", "tolerance", "input", "score", "sliderMin", "sliderMax"];
        metaKeys.forEach((key) => {
            if (question[key] !== undefined) {
                row[key] = question[key];
            }
        });
        if (question.type === "ox") {
            if (question.answer !== "O" && question.answer !== "X") {
                throw new Error(`${question.id} OX 정답`);
            }
            answerKey[question.id] = { choice: question.answer };
        } else if (question.type === "short") {
            if (!question.answer || question.answer.length > 40) {
                throw new Error(`${question.id} 단답`);
            }
            answerKey[question.id] = { text: question.answer };
        } else if (question.type === "choice") {
            if (!Array.isArray(question.wrongs) || question.wrongs.length !== 3 || !question.correct) {
                throw new Error(`${question.id} 보기`);
            }
            const slot = Number(question.id.slice(1)) % 4;
            const choices = [...question.wrongs];
            choices.splice(slot, 0, question.correct);
            if (new Set(choices).size !== 4) {
                throw new Error(`${question.id} 보기가 겹칩니다.`);
            }
            row.choices = choices;
            answerKey[question.id] = { choice: String(slot + 1), label: question.correct };
        } else if (question.type === "number" || question.type === "slider" || question.type === "timing") {
            const numeric = Number(question.answer);
            if (!Number.isFinite(numeric)) {
                throw new Error(`${question.id} 숫자 정답`);
            }
            answerKey[question.id] = question.type === "timing" ? { elapsedMs: numeric } : { number: numeric };
            row.input = question.input || question.type;
        } else {
            throw new Error(`${question.id} 유형`);
        }
        publicQuestions.push(row);
    }
    const studentTitles = new Set(["속담", "사자성어", "동요", "노래", "전래동화", "명절", "음식", "지리"]);
    bundles.push({
        id: bundle.id,
        mode: bundle.mode,
        title: bundle.title,
        audience: studentTitles.has(bundle.title) ? "student" : "teacher",
        questionIds,
        rules: bundle.mode === "speed"
            ? { timeLimitSec: 15, points: 1000, speedBonus: true }
            : { timeLimitSec: 20, points: 100, elimination: true, reviveCount: 1 }
    });
}

const expectedAnswers = publicQuestions.filter((question) => question.type !== "balance").length;
if (Object.keys(answerKey).length !== expectedAnswers) {
    throw new Error(`정답 수가 맞지 않습니다: ${Object.keys(answerKey).length}`);
}

function csvCell(value) {
    const text = value == null ? "" : String(value);
    if (/[",\n]/.test(text)) {
        return `"${text.replaceAll('"', '""')}"`;
    }
    return text;
}

const csvRows = ["id,mode,type,prompt,choice1,choice2,choice3,choice4,answer,timeLimitSec,image"];
for (const question of publicQuestions) {
    const key = answerKey[question.id];
    const choices = question.choices || [];
    csvRows.push([
        question.id,
        question.mode,
        question.type,
        question.prompt,
        choices[0],
        choices[1],
        choices[2],
        choices[3],
        key?.text || key?.choice || "",
        "",
        ""
    ].map(csvCell).join(","));
}

const gameSetPath = join(root, "docs", "formats", "game-set.json");
const gameSet = JSON.parse(readFileSync(gameSetPath, "utf8"));
gameSet.bundles = bundles;

writeFileSync(join(root, "public", "data", "questions.json"), `${JSON.stringify(publicQuestions, null, 2)}\n`);
writeFileSync(join(root, "docs", "formats", "answer-keys.json"), `${JSON.stringify(answerKey, null, 2)}\n`);
writeFileSync(join(root, "docs", "formats", "questions.csv"), `${csvRows.join("\n")}\n`);
writeFileSync(gameSetPath, `${JSON.stringify(gameSet, null, 2)}\n`);
writeFileSync(join(root, "public", "data", "game-set.json"), `${JSON.stringify(gameSet, null, 2)}\n`);

const leaked = publicQuestions.some((question) => "answer" in question || "correct" in question);
if (leaked) {
    throw new Error("학생용 문제 파일에 정답이 있습니다.");
}
console.log(`questions ${publicQuestions.length}, bundles ${bundles.length}, answers ${Object.keys(answerKey).length}`);
