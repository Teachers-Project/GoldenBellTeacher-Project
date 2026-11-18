import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import { getAuth, onAuthStateChanged, signInAnonymously } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import {
    collection,
    doc,
    getDoc,
    getFirestore,
    onSnapshot,
    serverTimestamp,
    setDoc
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";
import { CODE_ALPHABET, firebaseConfig } from "./config.js";

const ROOM_KEY = "goldenbell.hostRoomCode";
const status = document.getElementById("status");
const createButton = document.getElementById("create");
const roomSection = document.getElementById("room");
const codeText = document.getElementById("code");
const countText = document.getElementById("count");
const playerList = document.getElementById("players");

const auth = getAuth(initializeApp(firebaseConfig));
const db = getFirestore(auth.app);
let hostUid = null;
let stopPlayers = null;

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

function renderPlayers(snapshot) {
    const names = snapshot.docs
        .map((player) => player.data().nickname)
        .filter((nickname) => typeof nickname === "string" && nickname.length > 0)
        .sort((left, right) => left.localeCompare(right, "ko"));

    countText.textContent = String(names.length);
    playerList.replaceChildren();

    if (names.length === 0) {
        const item = document.createElement("li");
        item.className = "empty";
        item.textContent = "아직 참가자가 없습니다";
        playerList.append(item);
        return;
    }

    names.forEach((nickname) => {
        const item = document.createElement("li");
        item.textContent = nickname;
        playerList.append(item);
    });
}

function watchPlayers(code) {
    stopPlayers?.();
    stopPlayers = onSnapshot(collection(db, "rooms", code, "players"), renderPlayers, (error) => {
        showStatus(toKoreanError(error), true);
    });
}

function showRoom(code) {
    localStorage.setItem(ROOM_KEY, code);
    codeText.textContent = code;
    createButton.hidden = true;
    status.hidden = true;
    roomSection.hidden = false;
    watchPlayers(code);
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
