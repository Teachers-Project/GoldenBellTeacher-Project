// 틀린 사람은 탈락한다. 부활 기회가 있으면 다음 문제를 맞혀 돌아온다.
export function nextStanding(previous, question, correct) {
    if (!question?.elimination) {
        return null;
    }
    const allowance = Number(question.reviveCount || 0);
    const wasOut = previous?.eliminated === true;
    const revivesLeft = Number.isInteger(previous?.revivesLeft) ? previous.revivesLeft : allowance;
    if (wasOut && revivesLeft <= 0) {
        return { eliminated: true, revivesLeft: 0, award: false, revived: false };
    }
    if (wasOut && correct && revivesLeft > 0) {
        return { eliminated: false, revivesLeft: revivesLeft - 1, award: true, revived: true };
    }
    if (!correct) {
        return { eliminated: true, revivesLeft, award: false, revived: false };
    }
    return { eliminated: false, revivesLeft, award: true, revived: false };
}

export function resultMessage(result) {
    if (!result || result.eliminated === undefined) {
        return result?.correct ? "정답" : "오답";
    }
    if (result.revived) {
        return "부활";
    }
    if (result.eliminated && result.revivesLeft > 0) {
        return "탈락. 맞히면 돌아옵니다.";
    }
    if (result.eliminated) {
        return "탈락";
    }
    return result.correct ? "정답" : "오답";
}
