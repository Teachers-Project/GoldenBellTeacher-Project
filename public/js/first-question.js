import { questionFields } from "./round-flow.js";

// 정답은 이 파일에 없다. 학생 화면은 문제 문장만 가져온다.
let storedGameSet = null;
let storedQuestions = null;

export function useStoredCatalog(gameSet, questions) {
    if (gameSet) {
        storedGameSet = gameSet;
    }
    if (questions?.length) {
        storedQuestions = questions;
    }
}

async function readQuestions() {
    if (storedQuestions?.length) {
        return storedQuestions;
    }
    storedQuestions = await fetch("/data/questions.json", { cache: "no-store" }).then((response) => response.json());
    return storedQuestions;
}

async function readGameSet() {
    if (storedGameSet) {
        return storedGameSet;
    }
    storedGameSet = await fetch("/data/game-set.json", { cache: "no-store" }).then((response) => response.json());
    return storedGameSet;
}

export async function loadQuestionPrompt(questionId) {
    const questions = await readQuestions();
    const question = questions.find((item) => item.id === questionId);
    return question?.prompt || "";
}

// 랜덤으로 뽑을 때 한 판의 문제 수. 묶음을 고르면 묶음 문제 수가 이보다 많을 때만 잘라 쓴다.
export const ROUND_SIZE = { speed: 10, goldenbell: 30, chosung: 10, estimate: 10, balance: 10, timer: 10 };

function shuffleIds(ids) {
    const copy = [...ids];
    for (let index = copy.length - 1; index > 0; index -= 1) {
        const swap = Math.floor(Math.random() * (index + 1));
        [copy[index], copy[swap]] = [copy[swap], copy[index]];
    }
    return copy;
}

function topicOf(title) {
    return String(title || "").replace(/\s+\d+$/, "");
}

// 주제별 문제 수만큼 나눠 뽑는다. 속도 퀴즈 랜덤은 10문제, 골든벨 랜덤은 30문제다.
export function buildRoundIds(bundles, mode, bundleId) {
    if (bundleId !== "random") {
        const bundle = (bundles || []).find((item) => item.id === bundleId);
        const ids = shuffleIds(bundle?.questionIds || []);
        const limit = ROUND_SIZE[mode];
        return limit && ids.length > limit ? ids.slice(0, limit) : ids;
    }
    const grouped = new Map();
    (bundles || []).filter((item) => item.mode === mode).forEach((bundle) => {
        const name = topicOf(bundle.title);
        grouped.set(name, [...(grouped.get(name) || []), ...bundle.questionIds]);
    });
    const topics = [...grouped.values()];
    const bankSize = topics.reduce((sum, ids) => sum + ids.length, 0);
    const roundSize = Math.min(ROUND_SIZE[mode] || bankSize, bankSize);
    if (!bankSize || !roundSize) {
        return [];
    }
    const shares = topics.map((ids) => {
        const exact = ids.length / bankSize * roundSize;
        return {
            ids,
            count: Math.floor(exact),
            remainder: exact - Math.floor(exact) + Math.random() * 1e-9
        };
    });
    let left = roundSize - shares.reduce((sum, share) => sum + share.count, 0);
    shares.sort((leftShare, rightShare) => rightShare.remainder - leftShare.remainder);
    for (const share of shares) {
        if (left === 0) {
            break;
        }
        share.count += 1;
        left -= 1;
    }
    const picked = shares.flatMap((share) => shuffleIds(share.ids).slice(0, share.count));
    return shuffleIds(picked);
}

export async function loadRound(mode, bundleId, questionIds) {
    const [gameSet, questions] = await Promise.all([
        readGameSet(),
        readQuestions()
    ]);
    const stage = gameSet.stages.find((item) => item.mode === mode);
    const bundle = (gameSet.bundles || []).find((item) => item.id === bundleId);
    const ids = questionIds?.length ? questionIds : (bundle?.questionIds || stage?.questionIds || []);
    // "랜덤" 묶음은 특정 묶음이 없으므로, 단계 규칙이 없는 모드(초성·어림 등)는 같은 모드 묶음의 규칙(시간·점수)을 쓴다.
    const stageRules = stage?.rules && Object.keys(stage.rules).length ? stage.rules : null;
    const modeRules = (gameSet.bundles || []).find((item) => item.mode === mode && item.rules)?.rules;
    const rules = bundle?.rules || stageRules || modeRules || {};
    const byId = new Map(questions.map((item) => [item.id, item]));
    // 자료에서 빠진 문제는 건너뛴다. 번호는 실제로 나오는 문제 순서대로 다시 매긴다.
    return ids.map((questionId) => byId.get(questionId)).filter(Boolean).map((question, index) => {
        return {
            id: question.id,
            number: index + 1,
            type: question.type,
            prompt: question.prompt,
            choices: question.choices || [],
            timeLimitSec: Number(rules.timeLimitSec || 0),
            points: Number(rules.points || 0),
            speedBonus: rules.speedBonus === true,
            elimination: rules.elimination === true,
            reviveCount: Number(rules.reviveCount || 0),
            ...questionFields({ ...question, speedBonus: rules.speedBonus === true }),
            ...(question.targetMs != null ? { targetMs: Number(question.targetMs) } : {})
        };
    });
}

export async function loadSpeedRound() {
    return loadRound("speed");
}

export async function loadFirstQuestion() {
    const round = await loadSpeedRound();
    return round[0];
}
