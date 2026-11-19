import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import { getAuth, onAuthStateChanged, signInAnonymously } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import { doc, getDoc, getFirestore, onSnapshot, serverTimestamp, setDoc } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";
import { firebaseConfig } from "./config.js";
import { loadQuestionPrompt, useStoredCatalog } from "./first-question.js";
import { loadStoredMissions, loadStoredQuestions } from "./catalog.js";
import { rouletteView } from "./roulette.js";
import { resultMessage } from "./standing.js";

const JOIN_KEY = "goldenbell.join";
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
const playerChoices = document.getElementById("player-choices");
const choiceButtons = document.getElementById("choice-buttons");
const oxChoices = document.getElementById("ox-choices");
const answerO = document.getElementById("answer-o");
const answerX = document.getElementById("answer-x");
const shortForm = document.getElementById("short-form");
const shortInput = document.getElementById("short-input");
const shortSubmit = document.getElementById("short-submit");
const answerStatus = document.getElementById("answer-status");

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

function showStatus(message, isError = false) {
    status.hidden = message.length === 0;
    status.textContent = message;
    status.classList.toggle("error", isError);
}

function showAnswerMessage(message) {
    if (resultLabel && message !== resultLabel) {
        return;
    }
    oxChoices.hidden = true;
    shortForm.hidden = true;
    choiceButtons.hidden = true;
    answerStatus.hidden = false;
    answerStatus.textContent = message;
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
        item.textContent = `${index + 1}. ${choice}`;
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

function renderChoiceButtons(choices) {
    choiceButtons.replaceChildren();
    if (!choices?.length) {
        choiceButtons.hidden = true;
        return;
    }
    choiceButtons.hidden = false;
    choices.forEach((choice, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = `${index + 1}. ${choice}`;
        button.addEventListener("click", () => {
            submitAnswer({ choice: String(index + 1) });
        });
        choiceButtons.append(button);
    });
}

function showGoldenbell(room) {
    const sameQuestion = activeQuestion?.questionId === room.questionId;
    activeQuestion = {
        questionId: room.questionId,
        type: room.questionType,
        prompt: room.prompt,
        deadline: Number.POSITIVE_INFINITY
    };
    if (!sameQuestion) {
        resultLabel = "";
        hasAnswered = false;
        if (latestResult?.questionId === room.questionId) {
            resultLabel = resultMessage(latestResult);
        }
    }
    playerPrompt.textContent = room.prompt || "";
    const lockedOut = latestResult?.eliminated === true && (latestResult.revivesLeft || 0) <= 0 && latestResult.questionId !== room.questionId;
    renderPlayerChoices([]);
    lookUp.hidden = true;
    answerSection.hidden = false;
    oxChoices.hidden = true;
    shortForm.hidden = true;
    stopAnswerTimer?.();
    if (lockedOut) {
        showAnswerMessage("탈락");
        return;
    }
    if (resultLabel) {
        showAnswerMessage(resultLabel);
        return;
    }
    if (hasAnswered || room.phase === "result") {
        showAnswerMessage(hasAnswered ? "답을 냈습니다." : "오답");
        return;
    }
    answerStatus.hidden = !(latestResult?.eliminated && latestResult.revivesLeft > 0);
    answerStatus.textContent = answerStatus.hidden ? "" : "탈락. 맞히면 돌아옵니다.";
    renderChoiceButtons(room.choices || []);
}

function showQuestionControls(question) {
    const sameQuestion = activeQuestion?.questionId === question.questionId;
    activeQuestion = question;
    if (!sameQuestion) {
        resultLabel = "";
        hasAnswered = false;
        shortInput.value = "";
        answerStatus.hidden = true;
        if (latestResult?.questionId === question.questionId) {
            resultLabel = latestResult.correct ? "정답" : "오답";
        }
    }
    playerPrompt.textContent = question.prompt;
    renderPlayerChoices([]);
    choiceButtons.hidden = true;
    lookUp.hidden = true;
    answerSection.hidden = false;
    if (resultLabel) {
        showAnswerMessage(resultLabel);
        return;
    }
    if (hasAnswered) {
        showAnswerMessage("답을 냈습니다.");
        return;
    }
    if (Date.now() >= question.deadline) {
        showAnswerMessage("시간이 끝났습니다.");
        return;
    }
    answerStatus.hidden = true;
    const isShort = question.type === "short";
    oxChoices.hidden = isShort;
    shortForm.hidden = !isShort;
    answerO.disabled = false;
    answerX.disabled = false;
    shortSubmit.disabled = false;
    stopAnswerTimer?.();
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
            showAnswerMessage("답을 냈습니다.");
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
        if (!room?.startedAt || (room.phase !== "question" && room.phase !== "result")) {
            return;
        }
        if (room.phase === "question" && room.questionType !== "ox" && room.questionType !== "short") {
            return;
        }
        const prompt = room.prompt || await loadQuestionPrompt(room.questionId);
        showQuestionControls({
            questionId: room.questionId,
            type: room.questionType,
            prompt,
            deadline: room.startedAt.toMillis() + room.timeLimitSec * 1000
        });
    });
}

function leaveRoom(message) {
    sessionStorage.removeItem(JOIN_KEY);
    stopRoom?.();
    stopRoom = null;
    stopOwnAnswer?.();
    stopOwnAnswer = null;
    stopOwnResult?.();
    stopOwnResult = null;
    if (stopAnswerTimer) {
        clearInterval(stopAnswerTimer);
        stopAnswerTimer = null;
    }
    stopJoinRoulette();
    rouletteRoom = null;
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
}

async function submitAnswer(payload) {
    if (!activeQuestion || hasAnswered || resultLabel || Date.now() >= activeQuestion.deadline) {
        if (activeQuestion && Date.now() >= activeQuestion.deadline) {
            showAnswerMessage("시간이 끝났습니다.");
        }
        return;
    }
    answerO.disabled = true;
    answerX.disabled = true;
    shortSubmit.disabled = true;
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
        showAnswerMessage("답을 냈습니다.");
    } catch (error) {
        answerO.disabled = false;
        answerX.disabled = false;
        shortSubmit.disabled = false;
        choiceButtons.querySelectorAll("button").forEach((button) => {
            button.disabled = false;
        });
        showStatus(toKoreanError(error), true);
    }
}

async function submitChoice(choice) {
    await submitAnswer({ choice });
}

async function joinRoom(code, nickname) {
    const room = await getDoc(doc(db, "rooms", code));
    if (!room.exists()) {
        showStatus("없는 방 코드입니다.", true);
        return;
    }

    await setDoc(doc(db, "rooms", code, "players", currentUser.uid), {
        nickname,
        joinedAt: serverTimestamp()
    });
    sessionStorage.setItem(JOIN_KEY, JSON.stringify({ code, nickname }));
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
    submitChoice("O");
});

answerX.addEventListener("click", () => {
    submitChoice("X");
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
    if (code.length !== 4 || nickname.length === 0) {
        showStatus("방 코드 4자리와 닉네임을 입력해 주세요.", true);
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
    const storedQuestions = await loadStoredQuestions(db).catch(() => null);
    useStoredCatalog(null, storedQuestions);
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

    const saved = sessionStorage.getItem(JOIN_KEY);
    if (!saved) {
        return;
    }
    try {
        const { code, nickname } = JSON.parse(saved);
        await joinRoom(code, nickname);
    } catch (error) {
        sessionStorage.removeItem(JOIN_KEY);
        showStatus(toKoreanError(error), true);
    }
});
