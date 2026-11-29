// 질문 → 입력 → 집계 → 공개. 모드를 새로 만들지 않고 입력과 채점만 바꾼다.

export function roundInput(question) {
    if (question?.input) {
        return question.input;
    }
    if (question?.type === "short") {
        return "text";
    }
    if (question?.type === "number" || question?.type === "slider" || question?.type === "timing") {
        return question.type;
    }
    return "choice";
}

export function roundScore(question) {
    if (question?.score) {
        return question.score;
    }
    return question?.speedBonus ? "fastest" : "exact";
}

export function questionFields(question) {
    return {
        subject: question.subject || "",
        grade: question.grade || "",
        unit: question.unit || "",
        standard: question.standard || "",
        difficulty: question.difficulty || "",
        conceptTag: question.conceptTag || "",
        explanation: question.explanation || "",
        hints: Array.isArray(question.hints) ? question.hints.filter((hint) => typeof hint === "string") : [],
        image: question.image || "",
        tolerance: Number(question.tolerance || 0),
        input: roundInput(question),
        score: roundScore(question),
        sliderMin: Number(question.sliderMin ?? 0),
        sliderMax: Number(question.sliderMax ?? 100)
    };
}

export function choiceLabel(choice, index) {
    const text = String(choice || "").replace(/^\d+\s*[.)．]\s*/, "");
    return `${index + 1}. ${text}`;
}

export function questionTypeOf(question) {
    const input = roundInput(question);
    if (input === "text") {
        return "short";
    }
    if (input === "choice") {
        return question.type === "choice" ? "choice" : "ox";
    }
    return input;
}

export function normalizeAnswer(value) {
    return String(value || "").replace(/\s+/g, "").toLowerCase();
}

export function matchesKey(answer, key, tolerance = 0) {
    if (!answer || !key) {
        return false;
    }
    if (key.choice) {
        return answer.choice === key.choice;
    }
    if (key.text) {
        // 정답 글자 외에 함께 인정할 답(accept)이 있으면 그것도 맞다.
        const given = normalizeAnswer(answer.text);
        const accepted = [key.text, ...(Array.isArray(key.accept) ? key.accept : [])];
        return accepted.some((text) => normalizeAnswer(text) === given);
    }
    const actual = answer.number ?? answer.elapsedMs;
    const expected = key.number ?? key.elapsedMs;
    if (actual == null || expected == null) {
        return false;
    }
    return Math.abs(Number(actual) - Number(expected)) <= Number(tolerance || 0);
}

export function fastestPoints(maxPoints, limitMs, elapsedMs) {
    const ratio = Math.min(1, Math.max(0, 1 - elapsedMs / limitMs));
    return Math.round(100 + (maxPoints - 100) * ratio);
}

function voteOf(answer) {
    if (!answer) {
        return "";
    }
    if (answer.choice) {
        return String(answer.choice);
    }
    if (answer.text) {
        return normalizeAnswer(answer.text);
    }
    if (answer.number != null) {
        return String(answer.number);
    }
    return "";
}

function answerValue(answer) {
    if (!answer) {
        return null;
    }
    if (answer.number != null) {
        return Number(answer.number);
    }
    if (answer.elapsedMs != null) {
        return Number(answer.elapsedMs);
    }
    return null;
}

// 참가자별 정답 여부와 이번 문제 점수. 정답 글자는 반환하지 않는다.
export function judgeAnswers({ score, question, key, players, limitMs, startedAtMs }) {
    const maxPoints = Number(question.points || 0);
    const tolerance = Number(question.tolerance || 0);
    const listed = players.map((player) => ({
        id: player.id,
        answer: player.answer?.questionId === question.id ? player.answer : null
    }));

    if (score === "majority") {
        const counts = new Map();
        listed.forEach((player) => {
            const vote = voteOf(player.answer);
            if (vote) {
                counts.set(vote, (counts.get(vote) || 0) + 1);
            }
        });
        const best = Math.max(0, ...counts.values());
        const winners = new Set([...counts.entries()].filter(([, count]) => count === best).map(([vote]) => vote));
        return listed.map((player) => {
            const correct = best > 0 && winners.has(voteOf(player.answer));
            return { id: player.id, correct, roundPoints: correct ? maxPoints : 0 };
        });
    }

    if (score === "predict") {
        // 내 선택은 점수와 상관없다. 가장 많이 고른 쪽을 미리 맞힌 사람이 점수를 받는다.
        const winners = majorityChoices(listed.map((player) => player.answer));
        return listed.map((player) => {
            const predict = player.answer?.predict ? String(player.answer.predict) : "";
            const correct = winners.size > 0 && winners.has(predict);
            return { id: player.id, correct, roundPoints: correct ? maxPoints : 0 };
        });
    }

    if (score === "closest") {
        const target = Number(key?.number ?? key?.elapsedMs);
        const distances = listed.map((player) => {
            const value = answerValue(player.answer);
            const distance = value == null || !Number.isFinite(target) ? Infinity : Math.abs(value - target);
            return { id: player.id, distance };
        });
        const best = Math.min(...distances.map((item) => item.distance));
        return distances.map((item) => {
            const within = tolerance <= 0 || item.distance <= tolerance;
            const correct = item.distance === best && item.distance < Infinity && within;
            return { id: item.id, correct, roundPoints: correct ? maxPoints : 0 };
        });
    }

    return listed.map((player) => {
        const correct = matchesKey(player.answer, key, tolerance);
        let roundPoints = 0;
        if (correct) {
            const elapsed = player.answer?.answeredAtMs == null || startedAtMs == null ? null : player.answer.answeredAtMs - startedAtMs;
            roundPoints = score === "fastest" && elapsed != null && limitMs
                ? fastestPoints(maxPoints, limitMs, elapsed)
                : maxPoints;
        }
        return { id: player.id, correct, roundPoints };
    });
}

export function dealTeams(playerIds, teamCount, random = Math.random) {
    const ids = [...playerIds];
    for (let index = ids.length - 1; index > 0; index -= 1) {
        const swap = Math.floor(random() * (index + 1));
        [ids[index], ids[swap]] = [ids[swap], ids[index]];
    }
    const teams = {};
    ids.forEach((id, index) => {
        teams[id] = (index % teamCount) + 1;
    });
    return teams;
}

export function cycleTeam(current, teamCount) {
    const team = Number(current) || 1;
    return team >= teamCount ? 1 : team + 1;
}

// 가장 많이 고른 선택지 번호들. 동점이면 모두 다수로 본다.
export function majorityChoices(answers) {
    const counts = new Map();
    answers.forEach((answer) => {
        const vote = answer?.choice ? String(answer.choice) : "";
        if (vote) {
            counts.set(vote, (counts.get(vote) || 0) + 1);
        }
    });
    const best = Math.max(0, ...counts.values());
    return new Set([...counts.entries()].filter(([, count]) => best > 0 && count === best).map(([vote]) => vote));
}

// 모둠 이름. 비어 있으면 '1모둠'처럼 번호로 부른다.
export const TEAM_NAME_MAX = 10;
const TEAM_NAME_POOL = ["번개", "호랑이", "별똥별", "불꽃", "돌고래", "도토리", "구름", "북극곰", "해바라기", "로켓", "파도", "무지개", "올빼미", "청설모", "반딧불", "다람쥐", "고래", "솜사탕", "나침반", "눈사람"];

export function cleanTeamName(text) {
    return String(text || "").replace(/\s+/g, " ").trim().slice(0, TEAM_NAME_MAX);
}

export function teamLabel(names, team) {
    return cleanTeamName(names?.[team]) || `${team}모둠`;
}

export function suggestTeamNames(count, random = Math.random) {
    return shuffled(TEAM_NAME_POOL, random).slice(0, count);
}

// 팀별 합계와 평균. 인원이 다른 팀끼리 비교하도록 평균으로 순위를 매긴다.
export function teamStandings(playerIds, teams, pointsOf) {
    const byTeam = new Map();
    playerIds.forEach((id) => {
        const team = Number(teams?.[id] || 0);
        if (!team) {
            return;
        }
        const row = byTeam.get(team) || { team, members: 0, total: 0 };
        row.members += 1;
        row.total += Number(pointsOf(id) || 0);
        byTeam.set(team, row);
    });
    return [...byTeam.values()]
        .map((row) => ({ ...row, average: row.members ? Math.round(row.total / row.members) : 0 }))
        .sort((left, right) => right.average - left.average || left.team - right.team);
}

function shuffled(items, random) {
    const copy = [...items];
    for (let index = copy.length - 1; index > 0; index -= 1) {
        const swap = Math.floor(random() * (index + 1));
        [copy[index], copy[swap]] = [copy[swap], copy[index]];
    }
    return copy;
}

// 역할·비밀 미션 나누기. 팀이 있으면 팀마다 역할을 한 바퀴씩 돌려서 겹치지 않게 준다.
export function dealAssignments(playerIds, teams, items, random = Math.random) {
    const list = (items || []).filter((item) => typeof item === "string" && item);
    if (!list.length) {
        return {};
    }
    const groups = new Map();
    shuffled(playerIds, random).forEach((id) => {
        const team = Number(teams?.[id] || 0);
        groups.set(team, [...(groups.get(team) || []), id]);
    });
    const result = {};
    groups.forEach((ids) => {
        let deck = [];
        ids.forEach((id) => {
            if (!deck.length) {
                deck = shuffled(list, random);
            }
            result[id] = deck.pop();
        });
    });
    return result;
}

export function nextItem(current, items) {
    const list = (items || []).filter((item) => typeof item === "string" && item);
    if (!list.length) {
        return current;
    }
    const index = list.indexOf(current);
    return list[(index + 1) % list.length];
}

// 바로 앞 문제. 첫 문제이거나 없는 문제면 null.
export function previousOf(round, id) {
    const index = round.findIndex((item) => item.id === id);
    return index > 0 ? { question: round[index - 1], index: index - 1 } : null;
}

// 연속 정답: 3연속부터 문제 기본 점수의 10%씩, 최대 3단계(30%)까지 더 준다.
export const STREAK_START = 3;
export const STREAK_MAX_STEPS = 3;

export function nextStreak(before, counted) {
    return counted ? (Number(before) || 0) + 1 : 0;
}

export function streakBonus(streak, basePoints) {
    if (!(streak >= STREAK_START) || !(basePoints > 0)) {
        return 0;
    }
    const steps = Math.min(streak - STREAK_START + 1, STREAK_MAX_STEPS);
    return Math.round(basePoints * 0.1) * steps;
}
