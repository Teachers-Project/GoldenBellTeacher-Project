// 정답은 이 파일에 없다. 학생 화면은 문제 문장만 가져온다.
export async function loadQuestionPrompt(questionId) {
    const questions = await fetch("/data/questions.json").then((response) => response.json());
    const question = questions.find((item) => item.id === questionId);
    return question?.prompt || "";
}

export async function loadFirstQuestion() {
    const [gameSet, questions] = await Promise.all([
        fetch("/data/game-set.json").then((response) => response.json()),
        fetch("/data/questions.json").then((response) => response.json())
    ]);
    const stage = gameSet.stages[0];
    const questionId = stage.questionIds[0];
    const question = questions.find((item) => item.id === questionId);
    return {
        id: question.id,
        type: question.type,
        prompt: question.prompt,
        timeLimitSec: Number(stage.rules.timeLimitSec),
        points: Number(stage.rules.points),
        speedBonus: stage.rules.speedBonus === true
    };
}
