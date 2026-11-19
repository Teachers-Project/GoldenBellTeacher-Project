import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const projectId = "goldenbellteacher";

function wrap(value) {
    if (value === null || value === undefined) {
        return { nullValue: null };
    }
    if (typeof value === "boolean") {
        return { booleanValue: value };
    }
    if (typeof value === "number") {
        return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
    }
    if (typeof value === "string") {
        return { stringValue: value };
    }
    if (Array.isArray(value)) {
        return { arrayValue: { values: value.map(wrap) } };
    }
    return { mapValue: { fields: fieldsOf(value) } };
}

function fieldsOf(object) {
    const fields = {};
    for (const [key, value] of Object.entries(object)) {
        fields[key] = wrap(value);
    }
    return fields;
}

function write(name, data) {
    return {
        update: {
            name: `projects/${projectId}/databases/(default)/documents/${name}`,
            fields: fieldsOf(data)
        },
        updateMask: { fieldPaths: Object.keys(data) },
        currentDocument: { exists: false }
    };
}

function update(name, data) {
    return {
        update: {
            name: `projects/${projectId}/databases/(default)/documents/${name}`,
            fields: fieldsOf(data)
        },
        updateMask: { fieldPaths: Object.keys(data) }
    };
}

async function commit(token, writes) {
    const response = await fetch(`https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents:commit`, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json"
        },
        body: JSON.stringify({ writes })
    });
    if (!response.ok) {
        const detail = await response.text();
        throw new Error(`Firestore commit failed ${response.status}: ${detail.slice(0, 400)}`);
    }
}

const token = process.env.FIREBASE_TOKEN;
if (!token) {
    throw new Error("FIREBASE_TOKEN is missing.");
}

const questions = JSON.parse(readFileSync(join(root, "public", "data", "questions.json"), "utf8"));
const gameSet = JSON.parse(readFileSync(join(root, "public", "data", "game-set.json"), "utf8"));
const missions = JSON.parse(readFileSync(join(root, "public", "data", "missions.json"), "utf8"));
// 기본 정답 + 추가 문제(easy·more·school) 정답
const answers = Object.assign({}, ...["answer-keys.json", "easy-answers.json", "more-answers.json", "school-answers.json"]
    .map((name) => {
        try {
            return JSON.parse(readFileSync(join(root, "docs", "formats", name), "utf8"));
        } catch {
            return {};
        }
    }));

const writes = [
    update("gameSets/picnic-2026", gameSet),
    ...questions.map((question) => update(`questions/${question.id}`, question)),
    ...missions.map((mission) => update(`missions/${mission.id}`, mission)),
    ...Object.entries(answers).map(([id, answer]) => update(`answerKeys/${id}`, answer))
];

for (let index = 0; index < writes.length; index += 400) {
    await commit(token, writes.slice(index, index + 400));
}

console.log(`seeded ${questions.length} questions, ${missions.length} missions, ${Object.keys(answers).length} answers`);
