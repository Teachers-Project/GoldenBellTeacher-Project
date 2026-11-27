import { normalizeTheme } from "./theme.js";
// 문항 파일: 편집기에서 내보내고, 호스트 준비 화면에서 불러온다.
// 정답이 들어 있으므로 학생에게 나눠 주지 않는다. 불러온 정답은 교사 브라우저 메모리에만 둔다.
import { questionFields } from "./round-flow.js";
import { isValidImage } from "./question-image.js";

export const FILE_FORMAT = "goldenbell-questions";
export const FILE_VERSION = 1;

export const LIMITS = {
    maxBytes: 10 * 1024 * 1024,
    maxQuestions: 60,
    title: 40,
    prompt: 200,
    choice: 100,
    explanation: 300,
    shortAnswer: 40,
    shortAccept: 10,
    minTimeSec: 5,
    maxTimeSec: 120,
    minPoints: 100,
    maxPoints: 1000,
    // 방 결과 문서가 저장하는 점수 합계의 상한(Firestore 규칙). 문항 수 × 최대 점수가 넘으면 안 된다.
    totalPoints: 10000
};

export const DEFAULT_SETTINGS = { timeLimitSec: 15, maxPoints: 1000 };

const TYPES = ["choice", "ox", "short"];

// 편집기 문제 목록 → 내보낼 파일 객체.
// items: [{ type, prompt, choices?, key: { choice } | { text, accept } , explanation? }]
export function buildQuestionFile({ title, settings = {}, items, theme = null }) {
    return {
        ...(theme ? { theme: normalizeTheme(theme) } : {}),
        format: FILE_FORMAT,
        version: FILE_VERSION,
        title: String(title || "").trim(),
        settings: {
            timeLimitSec: Number(settings.timeLimitSec ?? DEFAULT_SETTINGS.timeLimitSec),
            maxPoints: Number(settings.maxPoints ?? DEFAULT_SETTINGS.maxPoints)
        },
        questions: items.map((item) => {
            const question = { type: item.type, prompt: String(item.prompt || "").trim() };
            if (item.type === "choice") {
                question.choices = (item.choices || []).map((text) => String(text).trim());
            }
            question.answer = item.type === "short"
                ? { text: item.key.text, accept: item.key.accept || [] }
                : { choice: String(item.key.choice) };
            if (item.explanation) {
                question.explanation = String(item.explanation).trim();
            }
            if (item.image) {
                question.image = String(item.image);
            }
            return question;
        })
    };
}

// 파일 글자 → 검사 결과. 통과하면 file에 정리된 내용이 들어 있다.
export function parseQuestionFile(text) {
    const errors = [];
    if (typeof text !== "string" || text.trim() === "") {
        return { ok: false, errors: ["파일이 비어 있습니다."], file: null };
    }
    if (new TextEncoder().encode(text).length > LIMITS.maxBytes) {
        return { ok: false, errors: [`파일이 너무 큽니다. ${Math.round(LIMITS.maxBytes / 1024)}KB 이하여야 합니다.`], file: null };
    }
    let data;
    try {
        data = JSON.parse(text);
    } catch {
        return { ok: false, errors: ["문항 파일 형식이 아닙니다. 편집기에서 내보낸 파일을 선택하세요."], file: null };
    }
    return validateQuestionFile(data, errors);
}

export function validateQuestionFile(data, errors = []) {
    if (!data || typeof data !== "object" || Array.isArray(data) || data.format !== FILE_FORMAT) {
        return { ok: false, errors: ["문항 파일 형식이 아닙니다. 편집기에서 내보낸 파일을 선택하세요."], file: null };
    }
    if (data.version !== FILE_VERSION) {
        return { ok: false, errors: [`지원하지 않는 파일 버전입니다 (${data.version}).`], file: null };
    }

    const title = typeof data.title === "string" ? data.title.trim() : "";
    if (!title) {
        errors.push("제목이 없습니다.");
    } else if ([...title].length > LIMITS.title) {
        errors.push(`제목은 ${LIMITS.title}자 이내여야 합니다.`);
    }

    const settings = data.settings || {};
    const timeLimitSec = Number(settings.timeLimitSec ?? DEFAULT_SETTINGS.timeLimitSec);
    const maxPoints = Number(settings.maxPoints ?? DEFAULT_SETTINGS.maxPoints);
    if (!Number.isInteger(timeLimitSec) || timeLimitSec < LIMITS.minTimeSec || timeLimitSec > LIMITS.maxTimeSec) {
        errors.push(`제한 시간은 ${LIMITS.minTimeSec}~${LIMITS.maxTimeSec}초 사이여야 합니다.`);
    }
    if (!Number.isInteger(maxPoints) || maxPoints < LIMITS.minPoints || maxPoints > LIMITS.maxPoints) {
        errors.push(`문항 최대 점수는 ${LIMITS.minPoints}~${LIMITS.maxPoints} 사이여야 합니다.`);
    }

    const list = Array.isArray(data.questions) ? data.questions : null;
    if (!list || list.length === 0) {
        errors.push("문항이 없습니다.");
        return { ok: false, errors, file: null };
    }
    if (list.length > LIMITS.maxQuestions) {
        errors.push(`문항은 ${LIMITS.maxQuestions}개 이하여야 합니다.`);
    }
    if (Number.isInteger(maxPoints) && list.length * maxPoints > LIMITS.totalPoints) {
        errors.push(`문항 수 × 최대 점수가 ${LIMITS.totalPoints}점을 넘습니다. 문항을 줄이거나 최대 점수를 낮추세요.`);
    }

    const questions = list.map((raw, index) => checkQuestion(raw, index + 1, errors));
    if (errors.length > 0) {
        return { ok: false, errors, file: null };
    }
    return {
        ok: true,
        errors: [],
        file: { title, settings: { timeLimitSec, maxPoints }, questions, theme: data.theme ? normalizeTheme(data.theme) : null }
    };
}

function checkQuestion(raw, number, errors) {
    const where = `${number}번 문항`;
    const fail = (message) => errors.push(`${where}: ${message}`);
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        fail("형식이 잘못되었습니다.");
        return null;
    }
    const type = raw.type;
    if (!TYPES.includes(type)) {
        fail("형식은 choice, ox, short 중 하나여야 합니다.");
        return null;
    }
    const prompt = typeof raw.prompt === "string" ? raw.prompt.trim() : "";
    if (!prompt) {
        fail("문제가 비어 있습니다.");
    } else if ([...prompt].length > LIMITS.prompt) {
        fail(`문제는 ${LIMITS.prompt}자 이내여야 합니다.`);
    }

    const question = { type, prompt };
    const answer = raw.answer && typeof raw.answer === "object" ? raw.answer : {};

    if (type === "choice") {
        const choices = Array.isArray(raw.choices) ? raw.choices.map((text) => (typeof text === "string" ? text.trim() : "")) : [];
        if (choices.length < 2 || choices.length > 5) {
            fail("보기는 2개에서 5개 사이여야 합니다.");
        } else if (choices.some((text) => !text || [...text].length > LIMITS.choice)) {
            fail(`보기는 비어 있지 않고 ${LIMITS.choice}자 이내여야 합니다.`);
        }
        const index = Number(answer.choice);
        if (!Number.isInteger(index) || index < 1 || index > choices.length) {
            fail("정답 번호가 보기 범위를 벗어났습니다.");
        }
        question.choices = choices;
        question.answer = { choice: String(answer.choice) };
    } else if (type === "ox") {
        if (answer.choice !== "O" && answer.choice !== "X") {
            fail("정답은 O 또는 X여야 합니다.");
        }
        question.answer = { choice: answer.choice };
    } else {
        const text = typeof answer.text === "string" ? answer.text.trim() : "";
        const accept = Array.isArray(answer.accept) ? answer.accept.map((item) => (typeof item === "string" ? item.trim() : "")).filter(Boolean) : [];
        if (!text) {
            fail("단답 정답이 비어 있습니다.");
        }
        if ([text, ...accept].some((item) => [...item].length > LIMITS.shortAnswer)) {
            fail(`단답 정답은 ${LIMITS.shortAnswer}자 이내여야 합니다.`);
        }
        if (accept.length > LIMITS.shortAccept) {
            fail(`함께 인정할 답은 ${LIMITS.shortAccept}개 이하여야 합니다.`);
        }
        question.answer = { text, accept };
    }

    if (raw.explanation != null) {
        const explanation = typeof raw.explanation === "string" ? raw.explanation.trim() : "";
        if ([...explanation].length > LIMITS.explanation) {
            fail(`해설은 ${LIMITS.explanation}자 이내여야 합니다.`);
        }
        if (explanation) {
            question.explanation = explanation;
        }
    }

    if (raw.image != null && raw.image !== "") {
        if (isValidImage(raw.image)) {
            question.image = raw.image;
        } else {
            fail("그림 형식이 잘못되었거나 너무 큽니다.");
        }
    }
    return question;
}

// 검사를 통과한 파일 → 호스트가 쓰는 문제 목록과 정답표.
// id는 "f1", "f2"…로 정한다(결과 문서의 questionId 12자 제한 안). 정답은 방에 올리지 않는다.
export function toRound(file) {
    const answerKeys = {};
    const questions = file.questions.map((item, index) => {
        const id = `f${index + 1}`;
        answerKeys[id] = item.answer;
        const base = {
            id,
            number: index + 1,
            type: item.type,
            prompt: item.prompt,
            choices: item.choices || [],
            image: item.image || "",
            timeLimitSec: file.settings.timeLimitSec,
            points: file.settings.maxPoints,
            speedBonus: true,
            elimination: false,
            reviveCount: 0
        };
        return {
            ...base,
            ...questionFields({ ...base, explanation: item.explanation || "" })
        };
    });
    return { questions, answerKeys };
}
