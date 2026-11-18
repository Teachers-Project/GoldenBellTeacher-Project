import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import { getAuth, onAuthStateChanged, signInAnonymously } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import {
    collection,
    doc,
    getDoc,
    getDocs,
    getFirestore,
    onSnapshot,
    serverTimestamp,
    setDoc,
    updateDoc
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";
import { CODE_ALPHABET, firebaseConfig } from "./config.js";
import { loadFirstQuestion } from "./first-question.js";

// 학생 화면이 불러오는 문제 파일에는 정답을 넣지 않는다.
const ANSWER_KEY = {
    q1: "O"
};

const ROOM_KEY = "goldenbell.hostRoomCode";
const status = document.getElementById("status");
const createButton = document.getElementById("create");
const roomSection = document.getElementById("room");
const codeText = document.getElementById("code");
const countText = document.getElementById("count");
const playerList = document.getElementById("players");
const startButton = document.getElementById("start");
const questionSection = document.getElementById("question");
const timerText = document.getElementById("timer");
const promptText = document.getElementById("prompt");

const auth = getAuth(initializeApp(firebaseConfig));
const db = getFirestore(auth.app);
let hostUid = null;
let roomCode = null;
let stopPlayers = null;
let stopRoom = null;
let stopAnswers = null;
let stopResults = null;
let stopTimer = null;
let playerDocs = [];
let answerDocs = [];
let resultsById = new Map();
let firstQuestion = null;
let scoreTask = null;
let scoredQuestionId = null;

function showStatus(message, isError = false) {
    status.hidden = false;
    status.textContent = message;
    status.classList.toggle("error", isError);
}

function makeCode() {
    const values = new Uint32Array(4);
    crypto.getRandomValues(values);
    return Array.from(values, (value) => CODE_ALPHABET[value % CODE_ALPHABET.length]).join("");
}

function renderPlayers() {
    const players = playerDocs
        .map((player) => ({
            id: player.id,
            nickname: player.data().nickname
        }))
        .filter((player) => typeof player.nickname === "string" && player.nickname.length > 0)
        .sort((left, right) => left.nickname.localeCompare(right.nickname, "ko"));

    countText.textContent = String(players.length);
    playerList.replaceChildren();

    if (players.length === 0) {
        const item = document.createElement("li");
        item.className = "empty";
        item.textContent = "아직 참가자가 없습니다";
        playerList.append(item);
        return;
    }

    players.forEach((player) => {
        const item = document.createElement("li");
        item.textContent = player.nickname;
        const result = resultsById.get(player.id);
        const stateLabel = result
            ? (result.correct ? `정답 ${result.points}점` : "오답")
            : (answerDocs.some((answer) => answer.id === player.id) ? "답 냄" : "");
        if (stateLabel) {
            const state = document.createElement("span");
            state.className = "player-state";
            state.textContent = stateLabel;
            item.append(state);
        }
        playerList.append(item);
    });
}

function watchPlayers(code) {
    stopPlayers?.();
    stopPlayers = onSnapshot(collection(db, "rooms", code, "players"), (snapshot) => {
        playerDocs = snapshot.docs;
        renderPlayers();
    }, (error) => {
        showStatus(toKoreanError(error), true);
    });
}

function watchAnswers(code) {
    stopAnswers?.();
    stopAnswers = onSnapshot(collection(db, "rooms", code, "answers"), (snapshot) => {
        answerDocs = snapshot.docs;
        renderPlayers();
    }, (error) => {
        showStatus(toKoreanError(error), true);
    });
}

function watchResults(code) {
    stopResults?.();
    stopResults = onSnapshot(collection(db, "rooms", code, "results"), (snapshot) => {
        resultsById = new Map(snapshot.docs.map((result) => [result.id, result.data()]));
        renderPlayers();
    }, (error) => {
        showStatus(toKoreanError(error), true);
    });
}

function speedPoints(room, answer) {
    const maxPoints = firstQuestion?.points || 1000;
    if (!firstQuestion?.speedBonus) {
        return maxPoints;
    }
    const limitMs = room.timeLimitSec * 1000;
    const elapsed = answer.answeredAt.toMillis() - room.startedAt.toMillis();
    const ratio = Math.min(1, Math.max(0, 1 - elapsed / limitMs));
    return Math.round(100 + (maxPoints - 100) * ratio);
}

async function writeScores(room) {
    const key = ANSWER_KEY[room.questionId];
    if (!key) {
        return;
    }
    const snapshot = await getDocs(collection(db, "rooms", roomCode, "answers"));
    if (snapshot.docs.some((answer) => !answer.data().answeredAt?.toMillis)) {
        return;
    }
    const answers = new Map(snapshot.docs.map((answer) => [answer.id, answer.data()]));
    await Promise.all(playerDocs.map((player) => {
        const answer = answers.get(player.id);
        const correct = answer?.questionId === room.questionId && answer?.choice === key;
        return setDoc(doc(db, "rooms", roomCode, "results", player.id), {
            correct,
            points: correct ? speedPoints(room, answer) : 0
        });
    }));
    scoredQuestionId = room.questionId;
}

function scoreQuestion(room) {
    if (scoreTask || scoredQuestionId === room.questionId || remainingSeconds(room.startedAt, room.timeLimitSec) > 0) {
        return;
    }
    scoreTask = writeScores(room)
        .catch((error) => showStatus(toKoreanError(error), true))
        .finally(() => {
            scoreTask = null;
        });
}

function remainingSeconds(startedAt, timeLimitSec) {
    const deadline = startedAt.toMillis() + timeLimitSec * 1000;
    return Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
}

function showQuestion(room) {
    startButton.hidden = true;
    questionSection.hidden = false;
    promptText.textContent = firstQuestion.prompt;
    const paint = () => {
        const left = remainingSeconds(room.startedAt, room.timeLimitSec);
        timerText.textContent = String(left);
        if (left === 0) {
            scoreQuestion(room);
        }
    };
    stopTimer?.();
    paint();
    stopTimer = setInterval(paint, 200);
}

function watchRoom(code) {
    stopRoom?.();
    stopRoom = onSnapshot(doc(db, "rooms", code), async (snapshot) => {
        const room = snapshot.data();
        if (room?.phase !== "question" || !room.startedAt) {
            startButton.hidden = false;
            questionSection.hidden = true;
            return;
        }
        firstQuestion = firstQuestion || await loadFirstQuestion();
        showQuestion(room);
    }, (error) => {
        showStatus(toKoreanError(error), true);
    });
}

function showRoom(code) {
    roomCode = code;
    localStorage.setItem(ROOM_KEY, code);
    codeText.textContent = code;
    createButton.hidden = true;
    status.hidden = true;
    roomSection.hidden = false;
    watchPlayers(code);
    watchAnswers(code);
    watchResults(code);
    watchRoom(code);
}

async function startQuestion() {
    startButton.disabled = true;
    try {
        firstQuestion = await loadFirstQuestion();
        await updateDoc(doc(db, "rooms", roomCode), {
            phase: "question",
            questionId: firstQuestion.id,
            questionType: firstQuestion.type,
            prompt: firstQuestion.prompt,
            timeLimitSec: firstQuestion.timeLimitSec,
            startedAt: serverTimestamp()
        });
    } catch (error) {
        showStatus(toKoreanError(error), true);
        startButton.disabled = false;
    }
}

async function createRoom() {
    createButton.disabled = true;
    showStatus("방을 만드는 중...");

    try {
        for (let attempt = 0; attempt < 5; attempt += 1) {
            const code = makeCode();
            const roomRef = doc(db, "rooms", code);
            const existing = await getDoc(roomRef);
            if (existing.exists()) {
                continue;
            }

            await setDoc(roomRef, {
                code,
                hostId: hostUid,
                phase: "lobby",
                createdAt: serverTimestamp()
            });
            showRoom(code);
            return;
        }
        showStatus("방 코드를 만들지 못했습니다. 다시 눌러 주세요.", true);
    } catch (error) {
        showStatus(toKoreanError(error), true);
    } finally {
        createButton.disabled = false;
    }
}

async function restoreRoom(uid) {
    const savedCode = localStorage.getItem(ROOM_KEY);
    if (!savedCode) {
        return false;
    }

    const snapshot = await getDoc(doc(db, "rooms", savedCode));
    if (!snapshot.exists() || snapshot.data().hostId !== uid) {
        localStorage.removeItem(ROOM_KEY);
        return false;
    }

    showRoom(savedCode);
    return true;
}

function toKoreanError(error) {
    if (error.code === "auth/configuration-not-found") {
        return "Authentication을 아직 시작하지 않았습니다. Firebase 콘솔에서 Authentication을 켜고 익명 로그인을 사용해 주세요.";
    }
    if (error.code === "auth/operation-not-allowed" || error.code === "auth/admin-restricted-operation") {
        return "익명 로그인이 꺼져 있습니다. Firebase 콘솔의 Authentication에서 익명을 켜 주세요.";
    }
    if (error.code === "permission-denied") {
        return "방을 만들 권한이 없습니다. Firestore 규칙을 배포했는지 확인해 주세요.";
    }
    return "연결에 실패했습니다. 인터넷 연결을 확인해 주세요.";
}

onAuthStateChanged(auth, async (user) => {
    if (!user) {
        signInAnonymously(auth).catch((error) => showStatus(toKoreanError(error), true));
        return;
    }

    hostUid = user.uid;
    try {
        const restored = await restoreRoom(user.uid);
        if (!restored) {
            showStatus("방을 만들면 코드가 나타납니다.");
            createButton.hidden = false;
        }
    } catch (error) {
        showStatus(toKoreanError(error), true);
        createButton.hidden = false;
    }
});

createButton.addEventListener("click", () => {
    createRoom();
});

startButton.addEventListener("click", () => {
    startQuestion();
});
