import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import { getAuth, onAuthStateChanged, signInAnonymously } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import { doc, getDoc, getFirestore, onSnapshot, serverTimestamp, setDoc } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";
import { firebaseConfig } from "./config.js";
import { loadQuestionPrompt } from "./first-question.js";

const JOIN_KEY = "goldenbell.join";
const form = document.getElementById("join-form");
const codeInput = document.getElementById("code-input");
const nicknameInput = document.getElementById("nickname-input");
const joinButton = document.getElementById("join");
const status = document.getElementById("status");
const waiting = document.getElementById("waiting");
const welcome = document.getElementById("welcome");
const lookUp = document.getElementById("look-up");
const answerSection = document.getElementById("answer");
const playerPrompt = document.getElementById("player-prompt");
const answerO = document.getElementById("answer-o");
const answerX = document.getElementById("answer-x");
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
let hasAnswered = false;
let resultLabel = "";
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
    answerO.hidden = true;
    answerX.hidden = true;
    answerStatus.hidden = false;
    answerStatus.textContent = message;
}

function watchOwnResult(code) {
    stopOwnResult?.();
    stopOwnResult = onSnapshot(doc(db, "rooms", code, "results", currentUser.uid), (snapshot) => {
        if (!snapshot.exists()) {
            return;
        }
        resultLabel = snapshot.data().correct ? "정답" : "오답";
        showAnswerMessage(resultLabel);
    });
}

function showOxButtons(question) {
    activeQuestion = question;
    playerPrompt.textContent = question.prompt;
    lookUp.hidden = true;
    answerSection.hidden = false;
    if (hasAnswered) {
        showAnswerMessage("답을 냈습니다.");
        return;
    }
    const remaining = question.deadline - Date.now();
    if (remaining <= 0) {
        showAnswerMessage("시간이 끝났습니다.");
        return;
    }
    answerO.hidden = false;
    answerX.hidden = false;
    answerO.disabled = false;
    answerX.disabled = false;
    answerStatus.hidden = true;
    stopAnswerTimer?.();
    stopAnswerTimer = setInterval(() => {
        if (!activeQuestion || hasAnswered) {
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
        hasAnswered = snapshot.exists();
        if (hasAnswered && activeQuestion) {
            showAnswerMessage("답을 냈습니다.");
        }
    });
}

function watchRoom(code) {
    stopRoom?.();
    stopRoom = onSnapshot(doc(db, "rooms", code), async (snapshot) => {
        const room = snapshot.data();
        if (room?.phase !== "question" || room.questionType !== "ox" || !room.startedAt) {
            return;
        }
        const prompt = room.prompt || await loadQuestionPrompt(room.questionId);
        showOxButtons({
            questionId: room.questionId,
            prompt,
            deadline: room.startedAt.toMillis() + room.timeLimitSec * 1000
        });
    });
}

function showWaiting(code, nickname) {
    joinedCode = code;
    form.hidden = true;
    waiting.hidden = false;
    welcome.textContent = `${code} 방에 입장했습니다. ${nickname}`;
    watchRoom(code);
    watchOwnAnswer(code);
    watchOwnResult(code);
}

async function submitChoice(choice) {
    if (!activeQuestion || hasAnswered || Date.now() >= activeQuestion.deadline) {
        if (activeQuestion && Date.now() >= activeQuestion.deadline) {
            showAnswerMessage("시간이 끝났습니다.");
        }
        return;
    }
    answerO.disabled = true;
    answerX.disabled = true;
    try {
        await setDoc(doc(db, "rooms", joinedCode, "answers", currentUser.uid), {
            questionId: activeQuestion.questionId,
            choice,
            answeredAt: serverTimestamp()
        });
        hasAnswered = true;
        showAnswerMessage("답을 냈습니다.");
    } catch (error) {
        answerO.disabled = false;
        answerX.disabled = false;
        showStatus(toKoreanError(error), true);
    }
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

answerO.addEventListener("click", () => {
    submitChoice("O");
});

answerX.addEventListener("click", () => {
    submitChoice("X");
});

codeInput.addEventListener("input", () => {
    codeInput.value = codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
});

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
