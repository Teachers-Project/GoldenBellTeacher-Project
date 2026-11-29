import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import { getAuth, onAuthStateChanged, signInAnonymously } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import { doc, getDoc, getFirestore, onSnapshot, serverTimestamp, setDoc } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";
import { firebaseConfig } from "./config.js";
import { loadQuestionPrompt } from "./first-question.js";
import { showImage } from "./question-image.js";
import { fillChoice } from "./choice-item.js";
import { loadStoredMissions } from "./catalog.js";
import { nicknameProblem } from "./nickname.js";
import { choiceLabel, teamLabel } from "./round-flow.js";
import { applyTheme } from "./theme.js";
import { rouletteView } from "./roulette.js";
import { resultMessage } from "./standing.js";

const JOIN_KEY = "goldenbell.join";
// 브라우저를 닫았다 열어도 같은 방으로 돌아오도록 localStorage에 둔다. 오래된 기록은 쓰지 않는다.
const JOIN_KEEP_MS = 6 * 60 * 60 * 1000;
function readSavedJoin() {
    try {
        const saved = JSON.parse(localStorage.getItem(JOIN_KEY) || "null");
        if (saved && typeof saved.code === "string" && typeof saved.nickname === "string" && Date.now() - Number(saved.savedAt || 0) < JOIN_KEEP_MS) {
            return saved;
        }
    } catch (error) {
        // 읽을 수 없는 기록은 없는 것으로 본다.
    }
    clearSavedJoin();
    return null;
}
function clearSavedJoin() {
    try {
        localStorage.removeItem(JOIN_KEY);
        sessionStorage.removeItem(JOIN_KEY);
    } catch (error) {
        // 저장소를 못 쓰는 브라우저에서는 건너뛴다.
    }
}
const presetCode = new URLSearchParams(location.search).get("code") || "";
const form = document.getElementById("join-form");
const codeInput = document.getElementById("code-input");
const nicknameInput = document.getElementById("nickname-input");
const joinButton = document.getElementById("join");
const status = document.getElementById("status");
const waiting = document.getElementById("waiting");
const welcome = document.getElementById("welcome");
const lookUp = document.getElementById("look-up");
const joinRoulette = document.getElementById("join-roulette");
const joinWheel = document.getElementById("join-wheel");
const joinMission = document.getElementById("join-mission");
const joinRouletteTimer = document.getElementById("join-roulette-timer");
const coopPad = document.getElementById("coop-pad");
const coopOwn = document.getElementById("coop-own");
const coopTapButton = document.getElementById("coop-tap");
const answerSection = document.getElementById("answer");
const playerPrompt = document.getElementById("player-prompt");
const playerImage = document.getElementById("player-image");
const playerChoices = document.getElementById("player-choices");
const choiceButtons = document.getElementById("choice-buttons");
const oxChoices = document.getElementById("ox-choices");
const answerO = document.getElementById("answer-o");
const answerX = document.getElementById("answer-x");
const shortForm = document.getElementById("short-form");
const shortInput = document.getElementById("short-input");
const shortSubmit = document.getElementById("short-submit");
const numberForm = document.getElementById("number-form");
const numberInput = document.getElementById("number-input");
const numberSubmit = document.getElementById("number-submit");
const sliderForm = document.getElementById("slider-form");
const sliderInput = document.getElementById("slider-input");
const sliderValue = document.getElementById("slider-value");
const sliderSubmit = document.getElementById("slider-submit");
const timingTap = document.getElementById("timing-tap");
const timingClock = document.getElementById("timing-clock");
const myTeam = document.getElementById("my-team");
const teamPick = document.getElementById("team-pick");
const teamButtons = document.getElementById("team-buttons");
const choiceStep = document.getElementById("choice-step");
const myAssignment = document.getElementById("my-assignment");
const assignmentKind = document.getElementById("assignment-kind");
const assignmentText = document.getElementById("assignment-text");
const answerStatus = document.getElementById("answer-status");
const confirmButton = document.getElementById("confirm-answer");
const answerDetail = document.getElementById("answer-detail");
// 정답·오답·탈락 표시만 빨강으로 보이게 표시 종류를 달아 둔다.
new MutationObserver(() => {
    answerStatus.dataset.tone = /^(정답|오답|탈락)/.test(answerStatus.textContent) ? "result" : "";
}).observe(answerStatus, { childList: true, characterData: true, subtree: true });
const rankingView = document.getElementById("ranking-view");
const rankingList = document.getElementById("ranking-list");
const myRank = document.getElementById("my-rank");

const auth = getAuth(initializeApp(firebaseConfig));
const db = getFirestore(auth.app);
let currentUser = null;
let pendingJoin = null;
let joinedCode = null;
let activeQuestion = null;
let stopRoom = null;
let stopOwnAnswer = null;
let stopAnswerTimer = null;
let stopRouletteTimer = null;
let missionList = [];
let rouletteRoom = null;
let coopRoom = null;
let localTaps = 0;
let sentTaps = 0;
let stopCoopFlush = null;
let coopSending = false;
let hasAnswered = false;
let resultLabel = "";
let latestResult = null;
let stopOwnResult = null;
let stopOwnPlayer = null;
let timingStarted = 0;
let stopTiming = null;
// 다수결 예측: 먼저 내 선택을 고르고, 다음에 다수가 고를 쪽을 고른다.
let pendingChoice = "";
let stopOwnAssignment = null;
let assignmentRound = 0;
let latestAssignment = null;
// 보기를 누르면 고르기만 하고, 확정 버튼을 눌러야 답이 제출된다.
let selectedChoice = "";
let latestRoom = null;
const ANSWERED_TEXT = "확정했습니다. 시간이 끝나면 정답이 나와요.";

function stopTimingClock() {
    if (stopTiming) {
        clearInterval(stopTiming);
        stopTiming = null;
    }
}

function timingMillis() {
    return Math.max(0, Date.now() - timingStarted);
}

function paintTimingClock(millis = timingMillis()) {
    timingClock.textContent = (millis / 1000).toFixed(2);
}

function showStatus(message, isError = false) {
    status.hidden = message.length === 0;
    status.textContent = message;
    status.classList.toggle("error", isError);
}

function hideInputs() {
    oxChoices.hidden = true;
    shortForm.hidden = true;
    choiceButtons.hidden = true;
    numberForm.hidden = true;
    sliderForm.hidden = true;
    timingTap.hidden = true;
    choiceStep.hidden = true;
    confirmButton.hidden = true;
}

function showAnswerMessage(message) {
    if (resultLabel && message !== resultLabel) {
        return;
    }
    hideInputs();
    answerStatus.hidden = false;
    answerStatus.textContent = message;
}

// 시간이 끝난 뒤 정답, 이번 문제 점수, 해설을 보여 준다(파일로 만든 방).
function renderReveal() {
    const room = latestRoom;
    if (!room || room.phase !== "result" || !activeQuestion || room.questionId !== activeQuestion.questionId) {
        answerDetail.hidden = true;
        answerDetail.textContent = "";
        return;
    }
    const key = room.revealedKey;
    const lines = [];
    if (latestResult?.questionId === room.questionId) {
        const rank = room.rankOf?.[currentUser?.uid]?.rank;
        lines.push(`이번 문제 +${latestResult.roundPoints}점 · 합계 ${latestResult.points}점${rank ? ` · 현재 ${rank}위` : ""}`);
        const streak = room.streakBonus ? room.streakOf?.[currentUser?.uid] : 0;
        if (streak >= 2) {
            const bonus = room.bonusOf?.[currentUser?.uid] || 0;
            lines.push(bonus > 0 ? `${streak}연속 정답 · 보너스 +${bonus}점` : `${streak}연속 정답`);
        }
    }
    if (key) {
        if (key.text != null) {
            lines.push(`정답: ${key.text}`);
        } else if (/^\d$/.test(key.choice) && room.choices?.[Number(key.choice) - 1] != null) {
            lines.push(`정답: ${choiceLabel(room.choices[Number(key.choice) - 1], Number(key.choice) - 1)}`);
        } else {
            lines.push(`정답: ${key.choice}`);
        }
        if (room.revealedExplanation) {
            lines.push(room.revealedExplanation);
        }
    }
    if (!lines.length) {
        answerDetail.hidden = true;
        answerDetail.textContent = "";
        return;
    }
    answerDetail.hidden = false;
    answerDetail.textContent = lines.join("\n");
}

function showMyRanking(room) {
    answerSection.hidden = true;
    lookUp.hidden = true;
    rankingView.hidden = false;
    rankingList.replaceChildren();
    (room.rankTop || []).forEach((row) => {
        const item = document.createElement("li");
        item.textContent = `${row.rank}위 ${row.nickname} ${row.points}점`;
        rankingList.append(item);
    });
    const mine = room.rankOf?.[currentUser?.uid];
    myRank.textContent = mine ? `내 순위 ${mine.rank}위 · ${mine.points}점` : "";
}

function watchOwnResult(code) {
    stopOwnResult?.();
    stopOwnResult = onSnapshot(doc(db, "rooms", code, "results", currentUser.uid), (snapshot) => {
        const result = snapshot.data();
        if (!result) {
            return;
        }
        latestResult = result;
        if (result.questionId !== activeQuestion?.questionId) {
            return;
        }
        resultLabel = resultMessage(result);
        renderReveal();
        showAnswerMessage(resultLabel);
    });
}

function renderPlayerChoices(choices) {
    playerChoices.replaceChildren();
    if (!choices?.length) {
        playerChoices.hidden = true;
        return;
    }
    playerChoices.hidden = false;
    choices.forEach((choice, index) => {
        const item = document.createElement("li");
        fillChoice(item, choice, index);
        playerChoices.append(item);
    });
}

function showLookUpOnly() {
    answerSection.hidden = true;
    lookUp.hidden = false;
    joinRoulette.hidden = true;
    coopPad.hidden = true;
    playerChoices.hidden = true;
    choiceButtons.hidden = true;
    stopJoinRoulette();
}

function stopJoinRoulette() {
    if (stopRouletteTimer) {
        clearInterval(stopRouletteTimer);
        stopRouletteTimer = null;
    }
}

function renderJoinRoulette() {
    if (!rouletteRoom) {
        return;
    }
    const view = rouletteView(missionList, rouletteRoom, Date.now());
    const spinning = view.kind === "spin" || view.kind === "wait";
    answerSection.hidden = true;
    lookUp.hidden = true;
    joinRoulette.hidden = false;
    joinWheel.hidden = !spinning;
    joinWheel.textContent = spinning ? view.text : "";
    joinMission.hidden = spinning;
    joinMission.textContent = spinning ? "" : view.text;
    joinRouletteTimer.hidden = view.kind !== "mission" && view.kind !== "done";
    joinRouletteTimer.textContent = view.kind === "done" ? "끝" : view.kind === "mission" ? String(view.seconds) : "";
}

async function showJoinRoulette(room) {
    rouletteRoom = room;
    if (!missionList.length) {
        const stored = await loadStoredMissions(db).catch(() => null);
        missionList = stored?.length
            ? stored
            : await fetch("/data/missions.json", { cache: "no-store" }).then((response) => response.json());
    }
    renderJoinRoulette();
    if (!stopRouletteTimer) {
        stopRouletteTimer = setInterval(renderJoinRoulette, 100);
    }
}

// 기본 동작: 보기를 고르고 확정 버튼으로 제출한다. 다수결 예측처럼 두 번 고르는 문제는 자기 동작을 넘긴다.
function pickChoice(value) {
    if (hasAnswered || (activeQuestion && Date.now() >= activeQuestion.deadline)) {
        return;
    }
    selectedChoice = value;
    choiceButtons.querySelectorAll("button").forEach((button, index) => {
        button.classList.toggle("picked", String(index + 1) === value);
    });
    answerO.classList.toggle("picked", value === "O");
    answerX.classList.toggle("picked", value === "X");
    syncConfirm();
}

function syncConfirm() {
    const open = Boolean(selectedChoice) && !hasAnswered && Boolean(activeQuestion) && Date.now() < activeQuestion.deadline;
    confirmButton.hidden = !open;
    if (open) {
        confirmButton.textContent = /^\d$/.test(selectedChoice) ? `${selectedChoice}번으로 확정` : `${selectedChoice}로 확정`;
        confirmButton.disabled = false;
    }
}

function renderChoiceButtons(choices, onPick = pickChoice) {
    choiceButtons.replaceChildren();
    if (!choices?.length) {
        choiceButtons.hidden = true;
        return;
    }
    choiceButtons.hidden = false;
    choices.forEach((choice, index) => {
        const button = document.createElement("button");
        button.type = "button";
        fillChoice(button, choice, index);
        if (onPick === pickChoice && selectedChoice === String(index + 1)) {
            button.classList.add("picked");
        }
        button.addEventListener("click", () => {
            onPick(String(index + 1));
        });
        choiceButtons.append(button);
    });
    if (onPick === pickChoice) {
        syncConfirm();
    }
}

function renderPredictStep(question) {
    if (!pendingChoice) {
        choiceStep.hidden = false;
        choiceStep.textContent = "1. 나는 어느 쪽인가요?";
        renderChoiceButtons(question.choices || [], (choice) => {
            pendingChoice = choice;
            renderPredictStep(question);
        });
        return;
    }
    choiceStep.hidden = false;
    choiceStep.textContent = "2. 가장 많은 사람이 고를 쪽은?";
    renderChoiceButtons(question.choices || [], (predict) => {
        submitAnswer({ choice: pendingChoice, predict });
    });
}

function hideAssignment() {
    myAssignment.hidden = true;
    stopOwnAssignment?.();
    stopOwnAssignment = null;
    latestAssignment = null;
}

// 배정 문서와 방의 회차 중 무엇이 먼저 와도 맞게 그린다.
function paintAssignment() {
    const fresh = latestAssignment && Number(latestAssignment.round) === assignmentRound;
    myAssignment.hidden = false;
    assignmentText.textContent = fresh ? latestAssignment.text : "곧 정해집니다. 큰 화면을 봐 주세요.";
}

function showAssignment(room) {
    answerSection.hidden = true;
    lookUp.hidden = true;
    joinRoulette.hidden = true;
    coopPad.hidden = true;
    assignmentRound = Number(room.assignRound || 0);
    assignmentKind.textContent = room.assignKind === "secret" ? "나의 비밀 미션" : `나의 ${room.assignTitle || "역할"}`;
    if (stopOwnAssignment) {
        paintAssignment();
        return;
    }
    stopOwnAssignment = onSnapshot(doc(db, "rooms", joinedCode, "assignments", currentUser.uid), (snapshot) => {
        latestAssignment = snapshot.data() || null;
        paintAssignment();
    });
}

function showGoldenbell(room) {
    showGoldenbellBody(room);
    renderReveal();
}

function showGoldenbellBody(room) {
    const sameQuestion = activeQuestion?.questionId === room.questionId;
    activeQuestion = {
        questionId: room.questionId,
        type: room.questionType,
        prompt: room.prompt,
        image: room.image || "",
        deadline: room.startedAt?.toMillis && room.timeLimitSec
            ? room.startedAt.toMillis() + room.timeLimitSec * 1000
            : Number.POSITIVE_INFINITY
    };
    if (!sameQuestion) {
        resultLabel = "";
        hasAnswered = false;
        if (latestResult?.questionId === room.questionId) {
            resultLabel = resultMessage(latestResult);
        }
    }
    playerPrompt.textContent = room.prompt || "";
    showImage(playerImage, room.image);
    const lockedOut = latestResult?.eliminated === true && (latestResult.revivesLeft || 0) <= 0 && latestResult.questionId !== room.questionId;
    renderPlayerChoices([]);
    lookUp.hidden = true;
    answerSection.hidden = false;
    hideInputs();
    if (stopAnswerTimer) {
        clearInterval(stopAnswerTimer);
        stopAnswerTimer = null;
    }
    if (lockedOut) {
        showAnswerMessage("탈락");
        return;
    }
    if (resultLabel) {
        showAnswerMessage(resultLabel);
        return;
    }
    if (hasAnswered || room.phase === "result") {
        showAnswerMessage(hasAnswered ? ANSWERED_TEXT : "오답");
        return;
    }
    answerStatus.hidden = !(latestResult?.eliminated && latestResult.revivesLeft > 0);
    answerStatus.textContent = answerStatus.hidden ? "" : "탈락. 맞히면 돌아옵니다.";
    renderChoiceButtons(room.choices || []);
    if (Number.isFinite(activeQuestion.deadline)) {
        stopAnswerTimer = setInterval(() => {
            if (!activeQuestion || hasAnswered || resultLabel) {
                return;
            }
            if (Date.now() >= activeQuestion.deadline) {
                showAnswerMessage("시간이 끝났습니다.");
                clearInterval(stopAnswerTimer);
            }
        }, 200);
    }
}

function showQuestionControls(question) {
    const sameQuestion = activeQuestion?.questionId === question.questionId;
    activeQuestion = question;
    if (!sameQuestion) {
        resultLabel = "";
        hasAnswered = false;
        pendingChoice = "";
        selectedChoice = "";
        answerO.classList.remove("picked");
        answerX.classList.remove("picked");
        shortInput.value = "";
        answerStatus.hidden = true;
        if (latestResult?.questionId === question.questionId) {
            resultLabel = latestResult.correct ? "정답" : "오답";
        }
    }
    playerPrompt.textContent = question.prompt;
    showImage(playerImage, question.image);
    renderPlayerChoices([]);
    choiceButtons.hidden = true;
    lookUp.hidden = true;
    answerSection.hidden = false;
    if (resultLabel) {
        showAnswerMessage(resultLabel);
        return;
    }
    if (hasAnswered) {
        showAnswerMessage(ANSWERED_TEXT);
        return;
    }
    if (Date.now() >= question.deadline) {
        showAnswerMessage("시간이 끝났습니다.");
        return;
    }
    answerStatus.hidden = true;
    hideInputs();
    const kind = question.type;
    if (kind !== "timing") {
        timingClock.hidden = true;
        stopTimingClock();
    }
    if (kind === "short") {
        shortForm.hidden = false;
    } else if (kind === "number") {
        numberForm.hidden = false;
    } else if (kind === "slider") {
        sliderInput.min = String(question.sliderMin ?? 0);
        sliderInput.max = String(question.sliderMax ?? 100);
        sliderInput.value = String(Math.round((Number(sliderInput.min) + Number(sliderInput.max)) / 2));
        sliderValue.textContent = sliderInput.value;
        sliderForm.hidden = false;
    } else if (kind === "timing") {
        if (!sameQuestion) {
            timingStarted = Date.now();
            stopTimingClock();
            paintTimingClock(0);
            stopTiming = setInterval(paintTimingClock, 30);
        }
        timingClock.hidden = false;
        timingTap.hidden = false;
    } else if (kind === "choice" && question.score === "predict") {
        renderPredictStep(question);
    } else if (kind === "choice") {
        renderChoiceButtons(question.choices || []);
    } else {
        oxChoices.hidden = false;
        syncConfirm();
    }
    answerO.disabled = false;
    answerX.disabled = false;
    shortSubmit.disabled = false;
    numberSubmit.disabled = false;
    sliderSubmit.disabled = false;
    timingTap.disabled = false;
    if (stopAnswerTimer) {
        clearInterval(stopAnswerTimer);
    }
    stopAnswerTimer = setInterval(() => {
        if (!activeQuestion || hasAnswered || resultLabel) {
            return;
        }
        if (Date.now() >= activeQuestion.deadline) {
            showAnswerMessage("시간이 끝났습니다.");
            clearInterval(stopAnswerTimer);
        }
    }, 200);
}

function watchOwnAnswer(code) {
    stopOwnAnswer?.();
    stopOwnAnswer = onSnapshot(doc(db, "rooms", code, "answers", currentUser.uid), (snapshot) => {
        const answer = snapshot.data();
        hasAnswered = Boolean(answer && answer.questionId === activeQuestion?.questionId);
        if (hasAnswered && activeQuestion && !resultLabel) {
            showAnswerMessage(ANSWERED_TEXT);
        }
    });
}

// 교사가 내보내면 내 참가자 문서가 사라진다. 한 번 있었다가 사라진 경우만 입장 화면으로 돌려보낸다.
function watchOwnPlayer(code) {
    stopOwnPlayer?.();
    let existed = false;
    stopOwnPlayer = onSnapshot(doc(db, "rooms", code, "players", currentUser.uid), (snapshot) => {
        if (snapshot.exists()) {
            existed = true;
        } else if (existed) {
            leaveRoom("교사가 방에서 내보냈습니다.");
        }
    });
}

function stopCoop() {
    if (stopCoopFlush) {
        clearInterval(stopCoopFlush);
        stopCoopFlush = null;
    }
    coopRoom = null;
}

function coopSecondsLeft(room) {
    if (!room?.startedAt || !room.timeLimitSec) {
        return 0;
    }
    return Math.max(0, Math.ceil((room.startedAt.toMillis() + room.timeLimitSec * 1000 - Date.now()) / 1000));
}

async function flushTaps() {
    if (!coopRoom || coopSending || localTaps === sentTaps || !currentUser || !joinedCode) {
        return;
    }
    const count = localTaps;
    coopSending = true;
    try {
        await setDoc(doc(db, "rooms", joinedCode, "taps", currentUser.uid), {
            count,
            updatedAt: serverTimestamp()
        });
        sentTaps = count;
    } catch (error) {
        showStatus(toKoreanError(error), true);
    } finally {
        coopSending = false;
    }
}

function showCoop(room) {
    coopRoom = room;
    answerSection.hidden = true;
    lookUp.hidden = true;
    joinRoulette.hidden = true;
    stopJoinRoulette();
    coopPad.hidden = false;
    const left = coopSecondsLeft(room);
    const open = room.phase === "tap" && left > 0;
    coopTapButton.disabled = !open;
    coopOwn.textContent = open ? String(localTaps) : `${localTaps} · 끝`;
    if (!open) {
        flushTaps();
    }
    if (!stopCoopFlush) {
        stopCoopFlush = setInterval(() => {
            if (coopRoom?.phase === "tap" && coopSecondsLeft(coopRoom) > 0) {
                flushTaps();
            }
        }, 1000);
    }
}

function watchRoom(code) {
    stopRoom?.();
    stopRoom = onSnapshot(doc(db, "rooms", code), async (snapshot) => {
        if (!snapshot.exists()) {
            leaveRoom("방이 초기화되었습니다. 새 코드를 입력해 주세요.");
            return;
        }
        const room = snapshot.data();
        latestRoom = room;
        applyTheme(room?.theme, document.getElementById("room-title"), document.getElementById("room-logo"));
        if (room?.phase !== "ranking") {
            rankingView.hidden = true;
        }
        if (room?.mode !== "assign" || room.phase !== "assign") {
            hideAssignment();
        }
        const team = room?.teams?.[currentUser?.uid];
        myTeam.hidden = !team;
        myTeam.textContent = team ? teamLabel(room.teamNames, team) : "";
        if (room?.mode === "coop-tap") {
            if (room.phase === "tap" || room.phase === "tap-result") {
                showCoop(room);
                return;
            }
            stopCoop();
            coopPad.hidden = true;
            showLookUpOnly();
            return;
        }
        if (room?.mode === "assign") {
            if (room.phase === "assign") {
                showAssignment(room);
                return;
            }
            showLookUpOnly();
            return;
        }
        if (room?.mode === "roulette") {
            if (room.phase === "spin") {
                await showJoinRoulette(room);
                return;
            }
            rouletteRoom = null;
            showLookUpOnly();
            return;
        }
        if (room?.mode === "goldenbell") {
            if (room.phase === "question" || room.phase === "result") {
                showGoldenbell(room);
                return;
            }
            if (room.phase === "board" || room.phase === "lobby") {
                showLookUpOnly();
            }
            return;
        }
        if (room?.phase === "ranking") {
            showMyRanking(room);
            return;
        }
        if (!room?.startedAt || (room.phase !== "question" && room.phase !== "result")) {
            return;
        }
        if (room.phase === "question" && !["ox", "short", "choice", "number", "slider", "timing"].includes(room.questionType)) {
            return;
        }
        const prompt = room.prompt || await loadQuestionPrompt(room.questionId);
        showQuestionControls({
            questionId: room.questionId,
            type: room.questionType,
            prompt,
            image: room.image || "",
            choices: room.choices || [],
            score: room.score || "",
            sliderMin: room.sliderMin,
            sliderMax: room.sliderMax,
            deadline: room.startedAt.toMillis() + room.timeLimitSec * 1000
        });
        renderReveal();
    });
}

document.getElementById("leave-room").addEventListener("click", () => {
    leaveRoom("방에서 나왔습니다. 새 코드를 입력하면 다시 참여할 수 있습니다.");
});

function leaveRoom(message) {
    applyTheme(null, document.getElementById("room-title"), document.getElementById("room-logo"));
    rankingView.hidden = true;
    clearSavedJoin();
    stopRoom?.();
    stopRoom = null;
    stopOwnAnswer?.();
    stopOwnAnswer = null;
    stopOwnResult?.();
    stopOwnResult = null;
    stopOwnPlayer?.();
    stopOwnPlayer = null;
    if (stopAnswerTimer) {
        clearInterval(stopAnswerTimer);
        stopAnswerTimer = null;
    }
    stopJoinRoulette();
    rouletteRoom = null;
    hideAssignment();
    stopTimingClock();
    timingClock.hidden = true;
    stopCoop();
    coopPad.hidden = true;
    joinedCode = null;
    activeQuestion = null;
    hasAnswered = false;
    resultLabel = "";
    form.hidden = false;
    waiting.hidden = true;
    joinRoulette.hidden = true;
    answerSection.hidden = true;
    myTeam.hidden = true;
    lookUp.hidden = false;
    joinButton.disabled = false;
    codeInput.value = "";
    showStatus(message);
}

function showWaiting(code, nickname) {
    joinedCode = code;
    form.hidden = true;
    waiting.hidden = false;
    joinRoulette.hidden = true;
    coopPad.hidden = true;
    localTaps = 0;
    sentTaps = 0;
    welcome.textContent = `${code} 방에 입장했습니다. ${nickname}`;
    watchRoom(code);
    watchOwnAnswer(code);
    watchOwnResult(code);
    watchOwnPlayer(code);
}

async function submitAnswer(payload) {
    if (!activeQuestion || hasAnswered || resultLabel || Date.now() >= activeQuestion.deadline) {
        if (activeQuestion && Date.now() >= activeQuestion.deadline) {
            showAnswerMessage("시간이 끝났습니다.");
        }
        return;
    }
    confirmButton.disabled = true;
    answerO.disabled = true;
    answerX.disabled = true;
    shortSubmit.disabled = true;
    numberSubmit.disabled = true;
    sliderSubmit.disabled = true;
    timingTap.disabled = true;
    choiceButtons.querySelectorAll("button").forEach((button) => {
        button.disabled = true;
    });
    try {
        await setDoc(doc(db, "rooms", joinedCode, "answers", currentUser.uid), {
            questionId: activeQuestion.questionId,
            ...payload,
            answeredAt: serverTimestamp()
        });
        hasAnswered = true;
        showAnswerMessage(ANSWERED_TEXT);
    } catch (error) {
        confirmButton.disabled = false;
        answerO.disabled = false;
        answerX.disabled = false;
        shortSubmit.disabled = false;
        numberSubmit.disabled = false;
        sliderSubmit.disabled = false;
        timingTap.disabled = false;
        choiceButtons.querySelectorAll("button").forEach((button) => {
            button.disabled = false;
        });
        showStatus(toKoreanError(error), true);
    }
}

async function submitChoice(choice) {
    await submitAnswer({ choice });
}

function showTeamPicker(code, nickname, count) {
    teamButtons.replaceChildren(...Array.from({ length: count }, (_, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = `${index + 1}모둠`;
        button.addEventListener("click", async () => {
            teamButtons.querySelectorAll("button").forEach((item) => { item.disabled = true; });
            try {
                await joinRoom(code, nickname, index + 1);
            } catch (error) {
                showStatus(toKoreanError(error), true);
                teamButtons.querySelectorAll("button").forEach((item) => { item.disabled = false; });
            }
        });
        return button;
    }));
    teamPick.hidden = false;
    showStatus("모둠을 골라 주세요.");
}

async function joinRoom(code, nickname, team = 0) {
    const room = await getDoc(doc(db, "rooms", code));
    if (!room.exists()) {
        showStatus("없는 방 코드입니다.", true);
        return;
    }

    const info = room.data();
    const teamCount = Number(info.teamCount || 0);
    // 자리 모둠 방: 모둠을 고른 뒤에만 입장한다.
    if (info.teamMode === "seat" && teamCount >= 2 && teamCount <= 8 && !team) {
        showTeamPicker(code, nickname, teamCount);
        return;
    }

    await setDoc(doc(db, "rooms", code, "players", currentUser.uid), {
        nickname,
        joinedAt: serverTimestamp(),
        ...(team >= 1 && team <= teamCount ? { team } : {})
    });
    teamPick.hidden = true;
    try {
        localStorage.setItem(JOIN_KEY, JSON.stringify({ code, nickname, savedAt: Date.now() }));
    } catch (error) {
        // 저장하지 못해도 입장은 계속된다.
    }
    showWaiting(code, nickname);
}

function toKoreanError(error) {
    if (error.code === "auth/configuration-not-found") {
        return "Authentication을 아직 시작하지 않았습니다. Firebase 콘솔에서 Authentication을 켜고 익명 로그인을 사용해 주세요.";
    }
    if (error.code === "auth/operation-not-allowed" || error.code === "auth/admin-restricted-operation") {
        return "익명 로그인이 꺼져 있습니다. Firebase 콘솔의 Authentication에서 익명을 켜 주세요.";
    }
    if (error.code === "permission-denied") {
        return "입장 권한이 없습니다. 방 코드를 다시 확인해 주세요.";
    }
    return "연결에 실패했습니다. 인터넷 연결을 확인해 주세요.";
}

coopTapButton.addEventListener("click", () => {
    if (!coopRoom || coopRoom.phase !== "tap" || coopSecondsLeft(coopRoom) <= 0) {
        return;
    }
    localTaps += 1;
    coopOwn.textContent = String(localTaps);
});

answerO.addEventListener("click", () => {
    pickChoice("O");
});

answerX.addEventListener("click", () => {
    pickChoice("X");
});

confirmButton.addEventListener("click", () => {
    if (selectedChoice) {
        submitChoice(selectedChoice);
    }
});

shortForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const text = shortInput.value.trim();
    if (!text) {
        showStatus("답을 입력해 주세요.", true);
        return;
    }
    submitAnswer({ text });
});

numberForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const number = Number(numberInput.value);
    if (!Number.isFinite(number)) {
        showStatus("숫자를 입력해 주세요.", true);
        return;
    }
    submitAnswer({ number });
});

sliderInput.addEventListener("input", () => {
    sliderValue.textContent = sliderInput.value;
});

sliderForm.addEventListener("submit", (event) => {
    event.preventDefault();
    submitAnswer({ number: Number(sliderInput.value) });
});

timingTap.addEventListener("click", () => {
    const elapsedMs = Math.round(timingMillis() / 10) * 10;
    stopTimingClock();
    paintTimingClock(elapsedMs);
    submitAnswer({ elapsedMs });
});

codeInput.addEventListener("input", () => {
    codeInput.value = codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
});

const cleanPreset = presetCode.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
if (cleanPreset) {
    codeInput.value = cleanPreset;
}

form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const code = codeInput.value.trim().toUpperCase();
    const nickname = nicknameInput.value.trim();
    const nicknameError = nicknameProblem(nickname);
    if (code.length !== 4 || nicknameError) {
        showStatus(nicknameError || "방 코드 4자리와 닉네임을 입력해 주세요.", true);
        return;
    }

    joinButton.disabled = true;
    showStatus("입장하는 중...");
    try {
        if (!currentUser) {
            pendingJoin = { code, nickname };
            await signInAnonymously(auth);
            return;
        }
        await joinRoom(code, nickname);
    } catch (error) {
        showStatus(toKoreanError(error), true);
    } finally {
        joinButton.disabled = false;
    }
});

onAuthStateChanged(auth, async (user) => {
    if (!user) {
        signInAnonymously(auth).catch((error) => showStatus(toKoreanError(error), true));
        return;
    }

    currentUser = user;
    // 문제 문장은 방 문서에 함께 온다. 참가자마다 문제 전체를 읽으면 읽기 횟수가 금방 찬다.
    const joinTarget = pendingJoin;
    pendingJoin = null;
    if (joinTarget) {
        try {
            await joinRoom(joinTarget.code, joinTarget.nickname);
        } catch (error) {
            showStatus(toKoreanError(error), true);
        }
        return;
    }

    // 새로고침·재시작 뒤 복귀: 방과 내 참가 기록이 아직 있을 때만 다시 들어간다.
    // 교사가 내보냈거나 방이 사라졌다면 입장 화면으로 둔다.
    const saved = readSavedJoin();
    if (!saved) {
        return;
    }
    try {
        const room = await getDoc(doc(db, "rooms", saved.code));
        const me = room.exists() ? await getDoc(doc(db, "rooms", saved.code, "players", currentUser.uid)) : null;
        if (!me?.exists()) {
            clearSavedJoin();
            return;
        }
        showWaiting(saved.code, me.data().nickname || saved.nickname);
    } catch (error) {
        showStatus(toKoreanError(error), true);
    }
});
