import { THEMES, FONTS, DEFAULT_THEME, applyTheme, normalizeTheme, compressLogo } from "./theme.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import {
    collection,
    doc,
    getDoc,
    getDocs,
    getFirestore,
    onSnapshot,
    deleteDoc,
    serverTimestamp,
    setDoc,
    updateDoc,
    writeBatch
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";
import { CODE_ALPHABET, firebaseConfig } from "./config.js";
import { ROUND_SIZE, buildRoundIds, loadRound, useStoredCatalog } from "./first-question.js";
import { checkTeacherFresh, loadAnswersFor, loadStoredGameSet, loadStoredMissions, loadStoredQuestions } from "./catalog.js";
import { rouletteView } from "./roulette.js";
import { nextStanding } from "./standing.js";
import { canPublishText } from "./nickname.js";
import { distributionOf } from "./distribution.js";
import { parseQuestionFile, toRound } from "./question-file.js";
import { rankPlayers, summarizeRanking, TOP_COUNT } from "./ranking.js";
import { showImage } from "./question-image.js";
import { PRESETS, presetSettings } from "./presets.js";
import { isMuted, onMuteChange, playAnnounce, playResult, setMuted, setScene, startCountdown, stopAll } from "./sound.js";
import { fillChoice } from "./choice-item.js";
import { choiceLabel, cleanTeamName, cycleTeam, dealAssignments, dealTeams, judgeAnswers, majorityChoices, nextItem, nextStreak, previousOf, questionTypeOf, roundInput, roundScore, streakBonus, suggestTeamNames, teamLabel, teamStandings } from "./round-flow.js";
const ROOM_KEY = "goldenbell.hostRoomCode";
// 새로 고치거나 다시 열었을 때 이어가는 방은 이 시간 안에 만든 방만이다. 오래된 방은 이어가지 않는다.
const ROOM_RESTORE_MS = 12 * 60 * 60 * 1000;
// 문제를 순서대로 푸는 모드. 골든벨만 번호판에서 고른다.
const LINEAR_MODES = ["speed", "chosung", "balance", "estimate", "timer"];
// 묶음 없이 시작하는 모드
const PLAIN_MODES = ["roulette", "coop-tap"];
// 대상별로 숨기는 모드. 학생용에는 룰렛, 교사용에는 역할·미션 뽑기를 보이지 않는다.
const HIDDEN_MODES = { student: ["roulette"], teacher: ["assign"] };
// 사이트에 함께 올리는 추가 자료. 정답은 이 파일들에 없고 Firestore answerKeys에만 있다.
const EXTRA_FILES = ["/data/easy-round.json", "/data/more-round.json", "/data/school-round.json"];
const MODE_BUTTONS = {};
// 문항 파일로 만든 방의 묶음 표시. 방 문서의 bundleId에 들어간다.
const FILE_BUNDLE = "file";
const status = document.getElementById("status");
const loginButton = document.getElementById("login");
const createButton = document.getElementById("create");
const presentButton = document.getElementById("present");
const qrImage = document.getElementById("qr");
const roomSection = document.getElementById("room");
const codeText = document.getElementById("code");
const resetButton = document.getElementById("reset");
const answerCount = document.getElementById("answer-count");
const reviewToggle = document.getElementById("review-toggle");
const controls = document.getElementById("controls");
const addTimeButton = document.getElementById("add-time");
const closeNowButton = document.getElementById("close-now");
const skipButton = document.getElementById("skip");
const prevButton = document.getElementById("prev-question");
const autoCloseBox = document.getElementById("auto-close");
const exportCsvButton = document.getElementById("export-csv");
const announceSection = document.getElementById("announce");
const announceList = document.getElementById("announce-list");
const announceNext = document.getElementById("announce-next");
const reviewTable = document.getElementById("review-table");
const countText = document.getElementById("count");
const playerList = document.getElementById("players");
const startButton = document.getElementById("start");
const teamTools = document.getElementById("team-tools");
const teamCountSelect = document.getElementById("team-count");
const assignTeamsButton = document.getElementById("assign-teams");
const teamNamesBox = document.getElementById("team-names");
const teamNameList = document.getElementById("team-name-list");
const suggestNamesButton = document.getElementById("suggest-names");
const questionSection = document.getElementById("question");
const timerText = document.getElementById("timer");
const promptText = document.getElementById("prompt");
const answerReveal = document.getElementById("answer-reveal");
const questionImage = document.getElementById("question-image");
const explanationText = document.getElementById("explanation");
const reviewList = document.getElementById("review-list");
const reviewHint = document.getElementById("review-hint");
const publishedText = document.getElementById("published");
const publishButton = document.getElementById("publish-answers");
const distributionBox = document.getElementById("distribution");
const choiceList = document.getElementById("choices");
const modePicker = document.getElementById("mode-picker");
const swatchBox = document.getElementById("theme-swatches");
const titleInput = document.getElementById("room-title-input");
const roomTitleEl = document.getElementById("room-title");
const roomLogoEl = document.getElementById("room-logo");
const fontRow = document.getElementById("font-row");
const logoInput = document.getElementById("logo-input");
const logoClear = document.getElementById("logo-clear");
const logoStatus = document.getElementById("logo-status");
let chosenTheme = { ...DEFAULT_THEME };
const TEAM_HINTS = {
    none: "",
    seat: "학생이 입장할 때 자기 모둠을 고릅니다. 대기실에서 교사가 옮길 수 있습니다.",
    random: "대기실에서 '모둠 나누기'를 누르면 무작위로 나뉩니다."
};
const teamModeButtons = { none: document.getElementById("team-none"), seat: document.getElementById("team-seat"), random: document.getElementById("team-random") };
const teamSetupCount = document.getElementById("team-setup-count");
const timeLimitSelect = document.getElementById("time-limit");
const streakCheck = document.getElementById("streak-bonus");
const teamSetupLabel = document.getElementById("team-setup-label");
const teamHint = document.getElementById("team-hint");
let chosenTeamMode = "none";
const audienceTeacherButton = document.getElementById("audience-teacher");
const audienceStudentButton = document.getElementById("audience-student");
const audienceSchoolButton = document.getElementById("audience-school");
const subjectLabel = document.getElementById("subject-label");
const subjectSelect = document.getElementById("subject");
const levelLabel = document.getElementById("level-label");
const levelSelect = document.getElementById("level");
const modeSpeedButton = document.getElementById("mode-speed");
const modeGoldenButton = document.getElementById("mode-goldenbell");
const modeRouletteButton = document.getElementById("mode-roulette");
const modeCoopButton = document.getElementById("mode-coop");
const modeBalanceButton = document.getElementById("mode-balance");
const modeEstimateButton = document.getElementById("mode-estimate");
const modeTimerButton = document.getElementById("mode-timer");
const modeChosungButton = document.getElementById("mode-chosung");
const modeAssignButton = document.getElementById("mode-assign");
const coopTeams = document.getElementById("coop-teams");
const assignSection = document.getElementById("assign");
const assignTitle = document.getElementById("assign-title");
const assignNote = document.getElementById("assign-note");
const assignList = document.getElementById("assign-list");
const dealAgainButton = document.getElementById("deal-again");
const teamRankingTitle = document.getElementById("team-ranking-title");
const teamRankingList = document.getElementById("team-ranking-list");
const coopSection = document.getElementById("coop");
const coopCount = document.getElementById("coop-count");
const coopTarget = document.getElementById("coop-target");
const coopClock = document.getElementById("coop-clock");
const bundleLabel = document.getElementById("bundle-label");
const bundleSelect = document.getElementById("bundle");
const fileInput = document.getElementById("file-input");
const fileStatus = document.getElementById("file-status");
const fileClearButton = document.getElementById("file-clear");
const rouletteSection = document.getElementById("roulette");
const rouletteWheel = document.getElementById("roulette-wheel");
const rouletteMission = document.getElementById("roulette-mission");
const rouletteTimer = document.getElementById("roulette-timer");
const spinAgainButton = document.getElementById("spin-again");
const boardTitle = document.getElementById("board-title");
const boardSection = document.getElementById("board");
const numbersBox = document.getElementById("numbers");
const revealButton = document.getElementById("reveal");
const nextButton = document.getElementById("next");
const backButton = document.getElementById("back-board");
const rankingSection = document.getElementById("ranking");
const rankingList = document.getElementById("ranking-list");
const roster = document.getElementById("roster");

const auth = getAuth(initializeApp(firebaseConfig));
const db = getFirestore(auth.app);
let hostUid = null;
let answerKey = {};
// 불러온 문항 파일 { title, questions, answerKeys, settings }. 정답은 이 브라우저 메모리에만 있고 Firestore에 올리지 않는다.
let fileRound = null;
let roomCode = null;
let stopPlayers = null;
let stopRoom = null;
let stopAnswers = null;
let stopResults = null;
let stopTimer = null;
let playerDocs = [];
let answerDocs = [];
let resultsById = new Map();
const history = new Map();
const historyOrder = [];
let speedRound = null;
let roundQuestions = null;
let roundMode = null;
let selectedMode = "speed";
let selectedAudience = "teacher";
let selectedSubject = "all";
// 중고등 교과의 학교급. 묶음의 levels에 들어 있는 학교급에서만 보인다.
let selectedLevel = "middle";
let assignDocs = [];
let stopAssignments = null;
let dealTask = null;
let roomMode = "speed";
let bundles = [];
let stages = [];
let roomBundleId = null;
let roomRoundIds = null;
let roundBundleId = null;
let roundKey = "";
const bundleChoice = {};
let openingNumber = false;
let currentQuestion = null;
let scoreTask = null;
let startTask = null;
let questionOpened = false;
let scoredQuestionId = null;
let scoreNoticeId = null;
let nextTask = null;
let spinTask = null;
let missionList = [];
let tapDocs = [];
let stopTaps = null;
let coopClosing = false;
let lastTapTotal = 0;
let tapAudio = null;
let liveRoom = null;
let roomEpoch = 0;
let gameTeamCount = 0;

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

function roundModeOf(mode) {
    if (mode === "goldenbell") {
        return "goldenbell";
    }
    return LINEAR_MODES.includes(mode) ? mode : "speed";
}

function nicknameOf(playerId) {
    const player = playerDocs.find((item) => item.id === playerId);
    return player?.data().nickname || "";
}

// 대기실에서 모둠마다 이름을 적는다. 비워 두면 번호로 부른다. 입력 중인 칸은 건드리지 않는다.
let nameInputCount = 0;

function renderTeamNames(room) {
    const count = Number(room?.teamCount || 0);
    const open = room?.phase === "lobby" && room?.teamMode !== "none" && count >= 2;
    teamNamesBox.hidden = !open;
    if (!open) {
        nameInputCount = 0;
        teamNameList.replaceChildren();
        return;
    }
    if (nameInputCount !== count) {
        nameInputCount = count;
        teamNameList.replaceChildren(...Array.from({ length: count }, (_, index) => {
            const label = document.createElement("label");
            const input = document.createElement("input");
            input.type = "text";
            input.maxLength = 10;
            input.dataset.team = String(index + 1);
            input.placeholder = `${index + 1}모둠`;
            input.setAttribute("aria-label", `${index + 1}모둠 이름`);
            input.addEventListener("change", saveTeamNames);
            label.append(Object.assign(document.createElement("span"), { textContent: `${index + 1}` }), input);
            return label;
        }));
    }
    teamNameList.querySelectorAll("input").forEach((input) => {
        if (document.activeElement !== input) {
            input.value = room.teamNames?.[input.dataset.team] || "";
        }
    });
}

function saveTeamNames() {
    const teamNames = {};
    teamNameList.querySelectorAll("input").forEach((input) => {
        const name = cleanTeamName(input.value);
        if (name && canPublishText(name)) {
            teamNames[input.dataset.team] = name;
        } else {
            input.value = "";
        }
    });
    updateDoc(doc(db, "rooms", roomCode), { teamNames })
        .catch((error) => showStatus(toKoreanError(error), true));
}

function hasTeams(room = liveRoom) {
    return Number(room?.teamCount || 0) >= 2 && room?.teams && Object.keys(room.teams).length > 0;
}

function renderAnswerCount(players) {
    const showing = Boolean(currentQuestion) && ["question", "result"].includes(liveRoom?.phase);
    answerCount.hidden = !showing;
    if (!showing) {
        return;
    }
    const ids = new Set(players.map((player) => player.id));
    const done = answerDocs.filter((answer) => ids.has(answer.id) && answer.data().questionId === currentQuestion.id).length;
    answerCount.replaceChildren("답 낸 사람 ", Object.assign(document.createElement("strong"), { textContent: String(done) }), ` / ${players.length}명`);
}

function renderPlayers() {
    syncControls();
    const players = playerDocs
        .map((player) => ({
            id: player.id,
            nickname: player.data().nickname
        }))
        .filter((player) => typeof player.nickname === "string" && player.nickname.length > 0)
        .sort((left, right) => left.nickname.localeCompare(right.nickname, "ko"));

    countText.textContent = String(players.length);
    renderAnswerCount(players);
    playerList.replaceChildren();

    if (players.length === 0) {
        const item = document.createElement("li");
        item.className = "empty";
        item.textContent = "아직 참가자가 없습니다";
        playerList.append(item);
        return;
    }

    const teamsOpen = liveRoom?.teamMode !== "none" && (hasTeams() || liveRoom?.teamMode === "seat");
    const teamLimit = Number(liveRoom?.teamCount || 0);
    if (teamsOpen) {
        // 모둠 번호 순으로 묶어 보여 준다. 모둠이 없는 학생은 맨 아래.
        players.sort((left, right) => {
            const a = Number(liveRoom?.teams?.[left.id] || 99);
            const b = Number(liveRoom?.teams?.[right.id] || 99);
            return a - b || left.nickname.localeCompare(right.nickname, "ko");
        });
    }
    players.forEach((player) => {
        const item = document.createElement("li");
        const team = Number(liveRoom?.teams?.[player.id] || 0);
        item.textContent = team ? `${teamLabel(liveRoom?.teamNames, team)} ${player.nickname}` : player.nickname;
        if (liveRoom?.phase === "lobby" && teamLimit >= 2 && teamsOpen) {
            const change = document.createElement("select");
            change.setAttribute("aria-label", `${player.nickname} 모둠 옮기기`);
            const blank = new Option("모둠 옮기기", "");
            change.append(blank);
            for (let number = 1; number <= teamLimit; number += 1) {
                change.append(new Option(teamLabel(liveRoom?.teamNames, number), String(number)));
            }
            change.addEventListener("change", () => {
                const target = Number(change.value);
                if (target < 1 || target > teamLimit) {
                    return;
                }
                const teams = { ...(liveRoom.teams || {}), [player.id]: target };
                updateDoc(doc(db, "rooms", roomCode), { teams })
                    .catch((error) => showStatus(toKoreanError(error), true));
            });
            item.append(change);
        }
        const answeredCurrent = answerDocs.some((answer) => answer.id === player.id && answer.data().questionId === currentQuestion?.id);
        // 문제가 없을 때(대기실·역할 배정) undefined === undefined가 참이 되지 않게 둘 다 확인한다.
        // 큰 화면에는 누가 맞았는지 보이지 않게 한다. 정답·오답은 마지막에 교사가 '문항별 결과'로 본다.
        const stateLabel = answeredCurrent ? "답 냄" : "";
        const kick = document.createElement("button");
        kick.type = "button";
        kick.className = "secondary kick";
        kick.textContent = "내보내기";
        kick.addEventListener("click", () => kickPlayer(player));
        item.append(kick);
        if (stateLabel) {
            const state = document.createElement("span");
            state.className = "player-state";
            state.textContent = stateLabel;
            item.append(state);
        }
        playerList.append(item);
    });
}

// 자리 모둠: 학생이 입장 때 고른 모둠을 방의 teams에 채운다. 교사가 이미 정한 학생은 건드리지 않는다.
function syncSeatTeams() {
    if (!liveRoom || liveRoom.teamMode !== "seat" || liveRoom.phase !== "lobby") {
        return;
    }
    const count = Number(liveRoom.teamCount || 0);
    const teams = { ...(liveRoom.teams || {}) };
    let changed = false;
    playerDocs.forEach((player) => {
        const picked = Number(player.data().team || 0);
        if (!teams[player.id] && picked >= 1 && picked <= count) {
            teams[player.id] = picked;
            changed = true;
        }
    });
    if (changed) {
        liveRoom = { ...liveRoom, teams };
        updateDoc(doc(db, "rooms", roomCode), { teams })
            .catch((error) => showStatus(toKoreanError(error), true));
    }
}

function watchPlayers(code) {
    stopPlayers?.();
    stopPlayers = onSnapshot(collection(db, "rooms", code, "players"), (snapshot) => {
        playerDocs = snapshot.docs;
        syncSeatTeams();
        renderPlayers();
        if (liveRoom?.phase === "ranking") {
            showRanking();
        }
    }, (error) => {
        showStatus(toKoreanError(error), true);
    });
}

function watchAnswers(code) {
    stopAnswers?.();
    stopAnswers = onSnapshot(collection(db, "rooms", code, "answers"), (snapshot) => {
        answerDocs = snapshot.docs;
        renderPlayers();
        maybeAutoClose();
        if (liveRoom?.phase === "result" && currentQuestion) {
            renderReview(liveRoom, currentQuestion);
        }
    }, (error) => {
        showStatus(toKoreanError(error), true);
    });
}

function watchResults(code) {
    stopResults?.();
    stopResults = onSnapshot(collection(db, "rooms", code, "results"), (snapshot) => {
        resultsById = new Map(snapshot.docs.map((result) => [result.id, result.data()]));
        renderPlayers();
        if (liveRoom?.phase === "ranking") {
            showRanking();
        }
    }, (error) => {
        showStatus(toKoreanError(error), true);
    });
}

// 방을 만들 때 고른 제한 시간이 있으면 그것을, 없으면 묶음·파일의 기본값을 쓴다.
function limitFor(fallback) {
    const chosen = Number(liveRoom?.timeLimitChoice || 0);
    return chosen >= 5 && chosen <= 600 ? chosen : fallback;
}

function roomQuestionPatch(question, index) {
    return {
        phase: "question",
        questionId: question.id,
        questionType: questionTypeOf(question),
        input: roundInput(question),
        score: roundScore(question),
        prompt: question.prompt,
        choices: question.choices || [],
        image: question.image || "",
        sliderMin: Number(question.sliderMin ?? 0),
        sliderMax: Number(question.sliderMax ?? 100),
        timeLimitSec: limitFor(question.timeLimitSec || 20),
        questionIndex: index,
        startedAt: serverTimestamp(),
        revealedAnswers: [],
        revealedKey: null,
        revealedExplanation: ""
    };
}

function sayScoreProblem(questionId, message) {
    if (scoreNoticeId === questionId) {
        return;
    }
    scoreNoticeId = questionId;
    showStatus(message, true);
}

async function writeScores(room) {
    const question = (roundQuestions || speedRound || []).find((item) => item.id === room.questionId);
    const goldenbell = (room.mode || roomMode) === "goldenbell";
    const score = roundScore(question);
    // 판을 열 때 정답이 없었으면, 그 사이에 넣은 정답을 한 번 더 읽는다.
    if (question && answerKey[room.questionId] == null && !["majority", "predict"].includes(score) && question.targetMs == null) {
        delete answerKey[room.questionId];
        await loadAnswersFor(db, [room.questionId], answerKey);
    }
    const key = answerKey[room.questionId] || (question?.targetMs != null ? { elapsedMs: question.targetMs } : null);
    if (!question) {
        sayScoreProblem(room.questionId, "이 문제를 채점할 수 없습니다. 방을 새로 만들어 주세요.");
        return;
    }
    if (!["majority", "predict"].includes(score) && !key) {
        sayScoreProblem(room.questionId, "이 문제 정답이 없습니다. 자료 넣기를 다시 실행한 뒤 채점해 주세요.");
        return;
    }
    const snapshot = await getDocs(collection(db, "rooms", roomCode, "answers"));
    if (snapshot.docs.some((answer) => answer.data().questionId === room.questionId && !answer.data().answeredAt?.toMillis)) {
        sayScoreProblem(room.questionId, "답 기록이 아직 안 왔습니다. 잠시 후 다시 눌러 주세요.");
        return;
    }
    const answers = new Map(snapshot.docs.map((answer) => [answer.id, answer.data()]));
    const judged = new Map(judgeAnswers({
        score,
        question,
        key,
        limitMs: room.timeLimitSec * 1000,
        startedAtMs: room.startedAt?.toMillis?.() ?? null,
        players: playerDocs.map((player) => {
            const answer = answers.get(player.id);
            return {
                id: player.id,
                answer: answer ? { ...answer, answeredAtMs: answer.answeredAt?.toMillis?.() ?? null } : null
            };
        })
    }).map((result) => [result.id, result]));
    if (!historyOrder.includes(room.questionId)) {
        historyOrder.push(room.questionId);
    }
    const marks = new Map();
    history.set(room.questionId, marks);
    // 연속 정답 보너스(방을 만들 때 켠 경우). 같은 문제를 다시 채점해도 두 번 더해지지 않게, 이 문제 직전 값을 따로 둔다.
    const bonusOn = room.streakBonus === true;
    const sameQuestion = room.streakQuestionId === room.questionId;
    const streakBase = (sameQuestion ? room.streakBeforeOf : room.streakOf) || {};
    const streakNow = {};
    const bonusNow = {};
    const totals = [];
    await Promise.all(playerDocs.map((player) => {
        const verdict = judged.get(player.id) || { correct: false, roundPoints: 0 };
        const previous = resultsById.get(player.id);
        const alreadyScored = previous?.questionId === room.questionId;
        const pastPoints = alreadyScored
            ? Math.max(0, (previous.points || 0) - (previous.roundPoints || 0))
            : (previous?.points || 0);
        const standing = goldenbell ? nextStanding(alreadyScored ? null : previous, question, verdict.correct) : null;
        const award = standing ? standing.award : verdict.correct;
        const baseRound = award
            ? (goldenbell ? (question.points || 100) : verdict.roundPoints)
            : 0;
        const counted = award && verdict.correct;
        const streak = bonusOn ? nextStreak(streakBase[player.id], counted) : 0;
        const bonus = bonusOn && counted ? streakBonus(streak, Number(question.points) || 100) : 0;
        if (bonusOn) {
            streakNow[player.id] = streak;
            if (bonus > 0) {
                bonusNow[player.id] = bonus;
            }
        }
        const roundPoints = baseRound + bonus;
        totals.push({ id: player.id, nickname: player.data().nickname, points: pastPoints + roundPoints });
        marks.set(player.id, award && verdict.correct);
        return setDoc(doc(db, "rooms", roomCode, "results", player.id), {
            questionId: room.questionId,
            correct: award && verdict.correct,
            roundPoints,
            points: pastPoints + roundPoints,
            ...(standing ? {
                eliminated: standing.eliminated,
                revivesLeft: standing.revivesLeft,
                revived: standing.revived
            } : {})
        });
    }));
    scoredQuestionId = room.questionId;
    await updateDoc(doc(db, "rooms", roomCode), {
        phase: "result",
        ...revealFields(room, question),
        // 학생 휴대폰에 "현재 N위"를 보여 주려고 순위를 방에 올린다.
        ...summarizeRanking(totals),
        ...(bonusOn ? {
            streakOf: streakNow,
            streakBeforeOf: sameQuestion ? (room.streakBeforeOf || {}) : (room.streakOf || {}),
            streakQuestionId: room.questionId,
            bonusOf: bonusNow
        } : {})
    });
}

// 파일로 만든 방과 골든벨 방은 채점이 끝난 뒤 학생 휴대폰에도 정답과 해설을 보여 준다. 정답은 이때 처음 방에 올라간다.
function explanationOf(question, questionId) {
    return question?.explanation || answerKey[questionId]?.explanation || "";
}

function revealFields(room, question) {
    const key = answerKey[room.questionId];
    const reveals = (room.bundleId || roomBundleId) === FILE_BUNDLE || (room.mode || roomMode) === "goldenbell";
    if (!reveals || !key) {
        return {};
    }
    return {
        revealedKey: key.text != null ? { text: key.text } : { choice: key.choice },
        revealedExplanation: explanationOf(question, room.questionId)
    };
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

async function goToNextQuestion(finishedId) {
    const round = speedRound || await ensureRound("speed");
    const index = round.findIndex((item) => item.id === finishedId);
    const next = round[index + 1];
    if (!next) {
        // 학생 휴대폰은 다른 사람 점수를 읽을 수 없어서, 상위 순위와 참가자별 순위를 방에 올려 준다.
        const rows = playerDocs.map((player) => ({
            id: player.id,
            nickname: player.data().nickname,
            points: resultsById.get(player.id)?.points || 0
        }));
        await updateDoc(doc(db, "rooms", roomCode), { phase: "ranking", ...summarizeRanking(rows) });
        return;
    }
    await updateDoc(doc(db, "rooms", roomCode), roomQuestionPatch(next, index + 1));
}

function paintClock() {
    const room = liveRoom;
    syncControls();
    if (room?.phase === "spin") {
        renderRoulette(room);
        return;
    }
    if (room?.phase === "tap" || room?.phase === "tap-result") {
        renderCoop(room);
        return;
    }
    if (room?.phase === "lobby") {
        return;
    }
    if (!room?.startedAt || !room.timeLimitSec) {
        return;
    }
    if (room.phase === "result") {
        timerText.textContent = "0";
        return;
    }
    if (room.phase !== "question") {
        return;
    }
    const left = remainingSeconds(room.startedAt, room.timeLimitSec);
    timerText.textContent = String(left);
    if (left > 0 && left <= 5) {
        startCountdown(`${room.questionId}`, left);
    }
    if (left === 0) {
        scoreQuestion(room);
    }
}

function showsChoices(room, goldenbell) {
    // 골든벨·밸런스·문항 파일 방은 큰 화면에도 보기를 보여준다.
    return goldenbell || (room.mode || roomMode) === "balance" || (room.bundleId || roomBundleId) === FILE_BUNDLE;
}

function renderChoices(choices) {
    choiceList.replaceChildren();
    if (!choices?.length) {
        choiceList.hidden = true;
        return;
    }
    choiceList.hidden = false;
    choices.forEach((choice, index) => {
        const item = document.createElement("li");
        fillChoice(item, choice, index);
        choiceList.append(item);
    });
}

function showAnswer(questionId) {
    const key = answerKey[questionId];
    const question = (roundQuestions || speedRound || []).find((item) => item.id === questionId);
    const label = key?.label || (question?.type === "number" || question?.type === "timing" ? (key?.number ?? "") : "") || key?.text || (question?.type === "ox" || question?.type === "choice" ? (key?.choice || "") : "") || (question?.targetMs != null ? `${(question.targetMs / 1000).toFixed(2)}초` : "");
    answerReveal.hidden = !label;
    answerReveal.textContent = label ? `정답 ${label}` : "";
}

const DISTRIBUTION_MODES = ["balance", "estimate", "chosung"];

// 결과 화면에 답 분포를 막대로 그린다. 밸런스·어림·초성만, 답이 하나라도 있을 때만.
function renderDistribution(room, question) {
    distributionBox.replaceChildren();
    distributionBox.hidden = true;
    if (!DISTRIBUTION_MODES.includes(room.mode || roomMode)) {
        return;
    }
    const answers = answerDocs.map((answer) => answer.data()).filter((data) => data.questionId === room.questionId);
    const { total, rows } = distributionOf({
        input: roundInput(question),
        question,
        key: answerKey[room.questionId],
        answers,
        canPublish: canPublishText
    });
    if (total === 0 || rows.length === 0) {
        return;
    }
    const top = Math.max(...rows.map((row) => row.count));
    const list = document.createElement("ol");
    list.className = "dist-list";
    rows.forEach((row) => {
        const item = document.createElement("li");
        item.className = "dist-row";
        if (row.correct) {
            item.classList.add("correct");
        } else if (row.count === top && !row.other) {
            item.classList.add("top");
        }
        const bar = document.createElement("span");
        bar.className = "dist-bar";
        bar.style.width = `${Math.max(row.count ? 2 : 0, Math.round(row.share * 100))}%`;
        const guessed = row.guessed ? ` · 예상 ${row.guessed}` : "";
        item.append(
            Object.assign(document.createElement("span"), { className: "dist-label", textContent: row.label }),
            Object.assign(document.createElement("span"), { className: "dist-track" }),
            Object.assign(document.createElement("span"), { className: "dist-count", textContent: `${row.count}명 ${Math.round(row.share * 100)}%${guessed}` })
        );
        item.querySelector(".dist-track").append(bar);
        list.append(item);
    });
    distributionBox.append(list);
    distributionBox.hidden = false;
}

function hideReview() {
    distributionBox.replaceChildren();
    distributionBox.hidden = true;
    reviewHint.hidden = true;
    reviewList.hidden = true;
    reviewList.replaceChildren();
    publishButton.hidden = true;
    publishedText.hidden = true;
    publishedText.textContent = "";
    explanationText.hidden = true;
    explanationText.textContent = "";
}

function renderPublished(room) {
    const lines = Array.isArray(room?.revealedAnswers) ? room.revealedAnswers.filter((text) => typeof text === "string" && text) : [];
    publishedText.hidden = lines.length === 0;
    publishedText.textContent = lines.join("\n");
}

function renderReview(room, question) {
    renderPublished(room);
    const texts = answerDocs
        .map((answer) => answer.data())
        .filter((answer) => answer.questionId === room.questionId && typeof answer.text === "string");
    const open = roundInput(question) === "text" && room.phase === "result" && texts.length > 0;
    reviewList.hidden = !open;
    reviewHint.hidden = !open;
    publishButton.hidden = !open;
    reviewList.replaceChildren();
    if (!open) {
        return;
    }
    texts.forEach((answer) => {
        const item = document.createElement("li");
        const allowed = canPublishText(answer.text);
        // 체크박스와 글자를 한 label로 묶어, 글자를 눌러도 체크된다.
        const label = document.createElement(allowed ? "label" : "span");
        if (allowed) {
            const box = document.createElement("input");
            box.type = "checkbox";
            box.value = answer.text;
            label.append(box);
        }
        label.append(Object.assign(document.createElement("span"), { textContent: allowed ? answer.text : "공개할 수 없는 답" }));
        item.append(label);
        reviewList.append(item);
    });
}

function showQuestion(room, question) {
    const questionChanged = currentQuestion?.id !== question.id;
    const goldenbell = (room.mode || roomMode) === "goldenbell";
    currentQuestion = question;
    liveRoom = room;
    startButton.hidden = true;
    boardSection.hidden = true;
    rankingSection.hidden = true;
    roster.hidden = false;
    questionSection.hidden = false;
    timerText.hidden = false;
    promptText.textContent = question.prompt;
    showImage(questionImage, question.image);
    renderChoices(showsChoices(room, goldenbell) ? question.choices : []);
    answerReveal.hidden = true;
    answerReveal.textContent = "";
    hideReview();
    revealButton.hidden = !goldenbell;
    revealButton.disabled = false;
    nextButton.hidden = true;
    backButton.hidden = true;
    rouletteSection.hidden = true;
    coopSection.hidden = true;
    spinAgainButton.hidden = true;
    if (questionChanged) {
        scoreNoticeId = null;
        renderPlayers();
    }
    paintClock();
    if (!stopTimer) {
        stopTimer = setInterval(paintClock, 200);
    }
}

function showResult(room, question) {
    const goldenbell = (room.mode || roomMode) === "goldenbell";
    currentQuestion = question;
    liveRoom = room;
    startButton.hidden = true;
    boardSection.hidden = true;
    rankingSection.hidden = true;
    roster.hidden = false;
    questionSection.hidden = false;
    timerText.hidden = false;
    promptText.textContent = question.prompt;
    showImage(questionImage, question.image);
    renderChoices(showsChoices(room, goldenbell) ? question.choices : []);
    timerText.textContent = "0";
    showAnswer(room.questionId);
    if (explanationOf(question, room.questionId)) {
        explanationText.hidden = false;
        explanationText.textContent = explanationOf(question, room.questionId);
    } else if ((room.mode || roomMode) === "balance") {
        const answers = answerDocs.map((answer) => answer.data()).filter((data) => data.questionId === room.questionId);
        const counts = new Map();
        answers.forEach((data) => {
            if (data.choice) {
                counts.set(data.choice, (counts.get(data.choice) || 0) + 1);
            }
        });
        // 선택지별 인원은 아래 분포 막대가 보여 준다. 여기는 다수를 맞힌 사람만 적는다.
        if (roundScore(question) === "predict") {
            const winners = majorityChoices(answers);
            const hits = answers.filter((data) => winners.has(String(data.predict || ""))).length;
            explanationText.hidden = false;
            explanationText.textContent = `다수를 맞힌 사람 ${hits}명`;
        } else {
            explanationText.hidden = true;
            explanationText.textContent = "";
        }
    } else {
        explanationText.hidden = true;
        explanationText.textContent = "";
    }
    renderReview(room, question);
    renderDistribution(room, question);
    revealButton.hidden = true;
    backButton.hidden = !goldenbell;
    const round = speedRound || [];
    const index = round.findIndex((item) => item.id === room.questionId);
    nextButton.textContent = index >= 0 && index < round.length - 1 ? "다음" : "순위";
    nextButton.hidden = goldenbell;
    nextButton.disabled = false;
    syncControls();
    rouletteSection.hidden = true;
    coopSection.hidden = true;
    spinAgainButton.hidden = true;
    renderPlayers();
}

function showRanking() {
    answerReveal.hidden = true;
    answerReveal.textContent = "";
    hideReview();
    questionSection.hidden = true;
    boardSection.hidden = true;
    revealButton.hidden = true;
    nextButton.hidden = true;
    backButton.hidden = true;
    rouletteSection.hidden = true;
    coopSection.hidden = true;
    spinAgainButton.hidden = true;
    startButton.hidden = true;
    roster.hidden = true;
    rankingSection.hidden = false;
    syncControls();
    renderTeamRanking();
    if (!reviewTable.hidden) {
        renderPlayerReview();
    }
    const rows = rankPlayers(playerDocs.map((player) => ({
        id: player.id,
        nickname: player.data().nickname,
        points: resultsById.get(player.id)?.points || 0
    })));
    // 큰 화면에는 5위까지만 보여 준다(공동 5위는 함께). 나머지는 각자 휴대폰에서 본다.
    const shown = rows.filter((player) => player.rank <= TOP_COUNT);
    rankingList.replaceChildren();
    shown.forEach((player) => {
        const item = document.createElement("li");
        item.textContent = `${player.rank}위 ${player.nickname} ${player.points}점`;
        rankingList.append(item);
    });
    if (rows.length > shown.length) {
        const rest = document.createElement("li");
        rest.className = "hint";
        rest.textContent = `그 밖의 ${rows.length - shown.length}명은 각자 휴대폰에서 순위를 확인합니다.`;
        rest.style.listStyle = "none";
        rankingList.append(rest);
    }
}

function questionLabelOf(id) {
    const question = (roundQuestions || speedRound || []).find((item) => item.id === id);
    return question?.prompt || "";
}

function csvCell(value) {
    let text = String(value ?? "");
    // 학생이 입력한 이름이 엑셀 수식으로 읽히지 않게 한다.
    if (/^[=+\-@\t\r]/.test(text)) {
        text = `'${text}`;
    }
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function exportResultsCsv() {
    const rows = rankPlayers(playerDocs
        .map((player) => ({ id: player.id, nickname: player.data().nickname, points: resultsById.get(player.id)?.points || 0 }))
        .filter((player) => typeof player.nickname === "string" && player.nickname));
    const lines = [["순위", "이름", "점수", ...historyOrder.map((id, index) => `문항${index + 1}`), "맞힌 수"]];
    rows.forEach((player) => {
        let right = 0;
        const marks = historyOrder.map((id) => {
            const mark = history.get(id)?.get(player.id);
            if (mark === true) {
                right += 1;
                return "O";
            }
            return mark === false ? "X" : "-";
        });
        lines.push([player.rank, player.nickname, player.points, ...marks, `${right}/${historyOrder.length}`]);
    });
    lines.push([]);
    historyOrder.forEach((id, index) => lines.push([`문항${index + 1}`, questionLabelOf(id)]));
    const text = "\uFEFF" + lines.map((line) => line.map(csvCell).join(",")).join("\r\n");
    const link = document.createElement("a");
    const date = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    link.href = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
    link.download = `클래스벨_결과_${roomCode || ""}_${date}.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

// 진행 도구: 문제가 열려 있는 동안만 쓴다.
function questionOpen() {
    const room = liveRoom;
    return Boolean(room && room.phase === "question" && room.startedAt && room.timeLimitSec
        && (room.mode || roomMode) !== "goldenbell" && scoredQuestionId !== room.questionId && !scoreTask);
}

function addTime() {
    if (!questionOpen()) {
        return;
    }
    const next = Math.min(600, Number(liveRoom.timeLimitSec) + 10);
    updateDoc(doc(db, "rooms", roomCode), { timeLimitSec: next })
        .catch((error) => showStatus(toKoreanError(error), true));
}

function closeNow() {
    if (!questionOpen()) {
        return;
    }
    const elapsed = Date.now() - liveRoom.startedAt.toMillis();
    const limit = Math.max(1, Math.floor(elapsed / 1000));
    if (limit >= liveRoom.timeLimitSec) {
        scoreQuestion(liveRoom);
        return;
    }
    updateDoc(doc(db, "rooms", roomCode), { timeLimitSec: limit })
        .catch((error) => showStatus(toKoreanError(error), true));
}

function maybeAutoClose() {
    if (!autoCloseBox.checked || !questionOpen() || !currentQuestion || currentQuestion.id !== liveRoom.questionId) {
        return;
    }
    const ids = new Set(playerDocs.map((player) => player.id));
    if (ids.size === 0) {
        return;
    }
    const done = new Set(answerDocs
        .filter((answer) => answer.data().questionId === liveRoom.questionId)
        .map((answer) => answer.id));
    if ([...ids].every((id) => done.has(id))) {
        closeNow();
    }
}

let skipArmed = null;

function syncControls() {
    controls.hidden = !questionOpen();
    if (controls.hidden && skipArmed) {
        disarmSkip();
    }
    if (controls.hidden && prevArmed) {
        disarmPrev();
    }
    syncPrevButton();
}

// 이전 문제로 돌아가기. 점수가 두 번 계산되지 않도록, 지금 문제에 답한 학생이 아직 없을 때만 연다.
//  - 앞 문제를 채점했으면: 그 문제의 결과 화면만 다시 보여 준다(다시 채점하지 않는다).
//  - 앞 문제를 건너뛰었으면(채점 안 함): 그 문제를 새 제한 시간으로 다시 연다.
let prevArmed = null;

function backTarget() {
    if (!questionOpen() || !liveRoom || !speedRound) {
        return null;
    }
    return previousOf(speedRound, liveRoom.questionId);
}

function someoneAnswered() {
    return answerDocs.some((answer) => answer.data().questionId === liveRoom?.questionId);
}

function syncPrevButton() {
    const target = backTarget();
    prevButton.hidden = !target;
    if (!target) {
        return;
    }
    const blocked = someoneAnswered();
    prevButton.disabled = blocked;
    prevButton.title = blocked ? "이 문제에 답한 학생이 있어 돌아갈 수 없습니다. 마감한 뒤 진행해 주세요." : "";
}

function disarmPrev() {
    clearTimeout(prevArmed);
    prevArmed = null;
    prevButton.textContent = "이전 문제";
    prevButton.classList.remove("armed");
}

function goBackQuestion() {
    const target = backTarget();
    if (!target || nextTask || someoneAnswered()) {
        return;
    }
    if (!prevArmed) {
        prevButton.textContent = "정말 돌아갈까요?";
        prevButton.classList.add("armed");
        prevArmed = setTimeout(disarmPrev, 3000);
        return;
    }
    disarmPrev();
    const { question, index } = target;
    const scored = history.has(question.id);
    const patch = roomQuestionPatch(question, index);
    nextTask = updateDoc(doc(db, "rooms", roomCode), scored
        ? { ...patch, phase: "result", ...revealFields({ ...liveRoom, questionId: question.id }, question) }
        : patch)
        .catch((error) => showStatus(toKoreanError(error), true))
        .finally(() => {
            nextTask = null;
        });
}

function skipQuestion() {
    if (!questionOpen() || nextTask) {
        return;
    }
    if (!skipArmed) {
        skipButton.textContent = "정말 건너뛸까요?";
        skipButton.classList.add("armed");
        skipArmed = setTimeout(disarmSkip, 3000);
        return;
    }
    const finishedId = liveRoom.questionId;
    disarmSkip();
    nextTask = goToNextQuestion(finishedId)
        .catch((error) => showStatus(toKoreanError(error), true))
        .finally(() => {
            nextTask = null;
        });
}

function disarmSkip() {
    clearTimeout(skipArmed);
    skipArmed = null;
    skipButton.textContent = "건너뛰기";
    skipButton.classList.remove("armed");
}

function kickPlayer(player) {
    if (!roomCode || !window.confirm(`${player.nickname} 학생을 내보낼까요?`)) {
        return;
    }
    deleteDoc(doc(db, "rooms", roomCode, "players", player.id))
        .catch((error) => showStatus(toKoreanError(error), true));
}

function renderPlayerReview() {
    reviewTable.replaceChildren();
    const head = document.createElement("tr");
    head.append(Object.assign(document.createElement("th"), { textContent: "이름" }));
    historyOrder.forEach((id, index) => {
        head.append(Object.assign(document.createElement("th"), { textContent: String(index + 1) }));
    });
    head.append(Object.assign(document.createElement("th"), { textContent: "맞힌 수" }));
    reviewTable.append(head);
    playerDocs
        .map((player) => ({ id: player.id, nickname: player.data().nickname }))
        .filter((player) => typeof player.nickname === "string" && player.nickname)
        .sort((left, right) => left.nickname.localeCompare(right.nickname, "ko"))
        .forEach((player) => {
            const row = document.createElement("tr");
            row.append(Object.assign(document.createElement("th"), { textContent: player.nickname }));
            let right = 0;
            historyOrder.forEach((id) => {
                const mark = history.get(id)?.get(player.id);
                const cell = document.createElement("td");
                if (mark === true) {
                    right += 1;
                    cell.textContent = "○";
                } else if (mark === false) {
                    cell.textContent = "✕";
                    cell.className = "wrong";
                } else {
                    cell.textContent = "·";
                }
                row.append(cell);
            });
            row.append(Object.assign(document.createElement("td"), { textContent: `${right}/${historyOrder.length}` }));
            reviewTable.append(row);
        });
}

// 순위 발표 화면: 5위부터 한 줄씩 열어 1위를 마지막에 보여 준다.
let announceRows = [];
let announceShown = 0;
let announceTeamRows = [];
let announceStage = "person";
const announceTitle = document.getElementById("announce-title");

// 모둠 순위: 1인 평균 점수가 높은 순서. 평균이 같으면 같은 순위.
function rankTeams() {
    if (!hasTeams()) {
        return [];
    }
    const standings = teamStandings(playerDocs.map((player) => player.id), liveRoom.teams, (id) => resultsById.get(id)?.points || 0);
    let rank = 0;
    return standings.map((row, index) => {
        if (index === 0 || row.average !== standings[index - 1].average) {
            rank = index + 1;
        }
        return { ...row, rank };
    });
}

function startAnnounceStage(stage) {
    announceStage = stage;
    announceShown = 0;
    announceList.replaceChildren();
    announceTitle.textContent = stage === "team" ? "모둠 순위 발표" : "순위 발표";
    announceRows = stage === "team" ? announceTeamRows.slice().reverse() : announceRows;
}

function openAnnounce() {
    const rows = rankPlayers(playerDocs.map((player) => ({
        id: player.id,
        nickname: player.data().nickname,
        points: resultsById.get(player.id)?.points || 0
    }))).filter((player) => player.rank <= TOP_COUNT);
    announceTeamRows = rankTeams();
    announceRows = rows.slice().reverse();
    // 개인 순위가 없고 모둠만 있으면 모둠 순위부터 시작한다.
    startAnnounceStage(announceRows.length === 0 && announceTeamRows.length ? "team" : "person");
    announceNext.hidden = announceRows.length === 0;
    announceNext.textContent = "다음 순위";
    announceSection.hidden = false;
    playAnnounce();
    announceNext.focus();
}

function revealNextRank() {
    if (announceShown >= announceRows.length) {
        if (announceStage === "person" && announceTeamRows.length) {
            startAnnounceStage("team");
        } else {
            closeAnnounce();
            return;
        }
    }
    const row = announceRows[announceShown];
    announceShown += 1;
    const item = document.createElement("li");
    item.className = row.rank === 1 ? "first" : "";
    const isTeam = announceStage === "team";
    item.append(
        Object.assign(document.createElement("span"), { className: "rank", textContent: `${row.rank}위` }),
        Object.assign(document.createElement("span"), { className: "name", textContent: isTeam ? `${teamLabel(liveRoom?.teamNames, row.team)} (${row.members}명)` : row.nickname }),
        Object.assign(document.createElement("span"), { className: "pts", textContent: isTeam ? `평균 ${row.average}점` : `${row.points}점` })
    );
    announceList.prepend(item);
    if (announceShown < announceRows.length) {
        announceNext.textContent = "다음 순위";
    } else {
        announceNext.textContent = !isTeam && announceTeamRows.length ? "모둠 순위 보기" : "마치기";
    }
}

function closeAnnounce() {
    announceSection.hidden = true;
    announceList.replaceChildren();
}

function renderTeamRanking() {
    teamRankingList.replaceChildren();
    const open = hasTeams();
    teamRankingTitle.hidden = !open;
    teamRankingList.hidden = !open;
    if (!open) {
        return;
    }
    const standings = teamStandings(playerDocs.map((player) => player.id), liveRoom.teams, (id) => resultsById.get(id)?.points || 0);
    standings.forEach((row, index) => {
        const item = document.createElement("li");
        item.textContent = `${index + 1}위 ${teamLabel(liveRoom?.teamNames, row.team)} · 평균 ${row.average}점 · ${row.members}명 합계 ${row.total}점`;
        teamRankingList.append(item);
    });
}

function showBoard(room) {
    liveRoom = room;
    startButton.hidden = true;
    questionSection.hidden = true;
    rankingSection.hidden = true;
    revealButton.hidden = true;
    nextButton.hidden = true;
    backButton.hidden = true;
    rouletteSection.hidden = true;
    coopSection.hidden = true;
    spinAgainButton.hidden = true;
    roster.hidden = false;
    boardSection.hidden = false;
    const bundle = bundles.find((item) => item.id === (room.bundleId || roomBundleId));
    boardTitle.textContent = (room.bundleId || roomBundleId) === "random" ? "랜덤" : (bundle?.title || "번호");
    const opened = new Set(room.openedIds || []);
    numbersBox.replaceChildren();
    roundQuestions.forEach((question) => {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = String(question.number);
        button.disabled = opened.has(question.id);
        button.addEventListener("click", () => {
            openNumber(question);
        });
        numbersBox.append(button);
    });
}

async function ensureRound(mode) {
    if (roomBundleId === FILE_BUNDLE) {
        if (!fileRound) {
            throw new Error("파일로 만든 방입니다. 새 방을 만들고 문항 파일을 다시 불러와 주세요.");
        }
        // 방을 새로 고쳐도 정답표가 비지 않도록 매번 메모리 정답을 채워 둔다.
        Object.assign(answerKey, fileRound.answerKeys);
        roundQuestions = fileRound.questions;
        roundMode = mode;
        roundBundleId = FILE_BUNDLE;
        roundKey = "";
        if (mode !== "goldenbell") {
            speedRound = roundQuestions;
        }
        return roundQuestions;
    }
    const id = roomBundleId || "";
    const ids = roomRoundIds || [];
    const key = ids.join(",");
    if (roundQuestions && roundMode === mode && roundBundleId === id && roundKey === key) {
        return roundQuestions;
    }
    const loaded = await loadRound(mode, id === "random" ? undefined : (id || undefined), ids);
    // 이번 판 문제의 정답만 읽어 둔다. 학생 화면에는 보내지 않는다.
    await loadAnswersFor(db, loaded.map((question) => question.id), answerKey);
    roundQuestions = loaded;
    roundMode = mode;
    roundBundleId = id;
    roundKey = key;
    if (mode !== "goldenbell") {
        speedRound = roundQuestions;
    }
    return roundQuestions;
}

async function loadMissions() {
    const stored = await loadStoredMissions(db).catch(() => null);
    if (stored?.length) {
        return stored;
    }
    const missions = await fetch("/data/missions.json", { cache: "no-store" }).then((response) => response.json());
    return Array.isArray(missions) ? missions : [];
}

async function spinRoulette() {
    if (spinTask) {
        return spinTask;
    }
    spinAgainButton.disabled = true;
    spinTask = (async () => {
        const missions = await loadMissions();
        missionList = missions;
        const pool = missions.filter((item) => item.id !== liveRoom?.missionId);
        const picked = pool[Math.floor(Math.random() * pool.length)];
        if (!picked) {
            throw new Error("미션이 없습니다.");
        }
        await updateDoc(doc(db, "rooms", roomCode), {
            phase: "spin",
            missionId: picked.id,
            mission: picked.mission,
            timeLimitSec: picked.timeLimitSec,
            startedAt: serverTimestamp()
        });
    })();
    try {
        await spinTask;
    } finally {
        spinTask = null;
        spinAgainButton.disabled = false;
    }
}

function renderRoulette(room) {
    liveRoom = room;
    startButton.hidden = true;
    questionSection.hidden = true;
    boardSection.hidden = true;
    rankingSection.hidden = true;
    revealButton.hidden = true;
    nextButton.hidden = true;
    backButton.hidden = true;
    roster.hidden = false;
    rouletteSection.hidden = false;
    const view = rouletteView(missionList, room, Date.now());
    const spinning = view.kind === "spin" || view.kind === "wait";
    rouletteWheel.hidden = !spinning;
    rouletteWheel.textContent = spinning ? view.text : "";
    rouletteMission.hidden = spinning;
    rouletteMission.textContent = spinning ? "" : view.text;
    rouletteTimer.hidden = view.kind !== "mission" && view.kind !== "done";
    rouletteTimer.textContent = view.kind === "done" ? "끝" : view.kind === "mission" ? String(view.seconds) : "";
    spinAgainButton.hidden = view.kind !== "done";
    coopSection.hidden = true;
}

function startLabel(mode) {
    if (mode === "roulette") {
        return "룰렛 돌리기";
    }
    if (mode === "coop-tap") {
        return "함께 시작";
    }
    if (mode === "assign") {
        return "뽑기 시작";
    }
    return "문제 시작";
}

function ensureTapAudio() {
    if (!tapAudio) {
        tapAudio = new AudioContext();
    }
    if (tapAudio.state === "suspended") {
        tapAudio.resume();
    }
}

function playTapBeat() {
    if (!tapAudio) {
        return;
    }
    const oscillator = tapAudio.createOscillator();
    const gain = tapAudio.createGain();
    oscillator.frequency.value = 660;
    gain.gain.setValueAtTime(0.08, tapAudio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, tapAudio.currentTime + 0.08);
    oscillator.connect(gain);
    gain.connect(tapAudio.destination);
    oscillator.start();
    oscillator.stop(tapAudio.currentTime + 0.08);
}

function tapTotal() {
    return tapDocs.reduce((sum, tap) => sum + Number(tap.data().count || 0), 0);
}

function renderCoopTeams(room) {
    coopTeams.replaceChildren();
    const open = hasTeams(room);
    coopTeams.hidden = !open;
    if (!open) {
        return;
    }
    const counts = new Map(tapDocs.map((tap) => [tap.id, Number(tap.data().count || 0)]));
    const standings = teamStandings(playerDocs.map((player) => player.id), room.teams, (id) => counts.get(id) || 0);
    standings.forEach((row) => {
        const item = document.createElement("li");
        item.textContent = `${teamLabel(room.teamNames, row.team)} ${row.total}번 · 1인 평균 ${row.average}번`;
        coopTeams.append(item);
    });
}

function renderCoop(room) {
    liveRoom = room;
    startButton.hidden = true;
    questionSection.hidden = true;
    boardSection.hidden = true;
    rankingSection.hidden = true;
    revealButton.hidden = true;
    nextButton.hidden = true;
    backButton.hidden = true;
    rouletteSection.hidden = true;
    spinAgainButton.hidden = true;
    roster.hidden = false;
    coopSection.hidden = false;
    const total = tapTotal();
    const target = Number(room.targetCount || 100);
    const left = room.startedAt ? remainingSeconds(room.startedAt, room.timeLimitSec || 20) : 0;
    coopCount.textContent = String(total);
    renderCoopTeams(room);
    coopTarget.textContent = `목표 ${target}`;
    coopClock.textContent = room.phase === "tap-result" ? (total >= target ? "성공" : "끝") : String(left);
    if (total > lastTapTotal) {
        playTapBeat();
    }
    lastTapTotal = total;
    if (room.phase === "tap-result" && room.startedAt) {
        playResult(`coop:${room.startedAt.toMillis?.() ?? room.startedAt}`, total >= target ? "sting" : "coopfail");
    }
    if (room.phase === "tap" && !coopClosing && room.startedAt && (left === 0 || total >= target)) {
        coopClosing = true;
        updateDoc(doc(db, "rooms", roomCode), { phase: "tap-result" })
            .catch((error) => showStatus(toKoreanError(error), true))
            .finally(() => {
                coopClosing = false;
            });
    }
}

function watchRoom(code) {
    stopRoom?.();
    stopRoom = onSnapshot(doc(db, "rooms", code), async (snapshot) => {
        const room = snapshot.data();
        const epoch = ++roomEpoch;
        if (room?.mode) {
            roomMode = room.mode;
        }
        if (room) {
            roomBundleId = room.bundleId || null;
            roomRoundIds = Array.isArray(room.roundIds) ? room.roundIds : null;
        }
        if (room?.phase !== "assign") {
            assignSection.hidden = true;
            dealAgainButton.hidden = true;
        }
        renderTeamNames(room);
        if (!room || room.phase === "lobby") {
            liveRoom = room || null;
            setScene(room ? "lobby" : "none");
            syncSeatTeams();
            startButton.hidden = false;
            // 방 만들 때 '안 함'·'자리 모둠'을 골랐으면 무작위 나누기 도구를 숨긴다. 예전 방은 그대로 보인다.
            teamTools.hidden = !(!room?.teamMode || room.teamMode === "random");
            questionSection.hidden = true;
            boardSection.hidden = true;
            rankingSection.hidden = true;
            revealButton.hidden = true;
            startButton.textContent = startLabel(room?.mode || roomMode);
            nextButton.hidden = true;
            backButton.hidden = true;
            rouletteSection.hidden = true;
            coopSection.hidden = true;
            spinAgainButton.hidden = true;
            hideReview();
            renderPlayers();
            return;
        }
        teamTools.hidden = true;
        if (room.phase === "assign" || room.phase === "spin" || room.phase === "tap" || room.phase === "tap-result" || room.phase === "ranking" || room.phase === "board") {
            setScene("none");
        }
        if (room.phase === "assign") {
            liveRoom = room;
            renderAssign(room);
            return;
        }
        if (room.phase === "spin") {
            if (!missionList.length) {
                missionList = await loadMissions();
            }
            if (epoch !== roomEpoch) {
                return;
            }
            renderRoulette(room);
            if (!stopTimer) {
                stopTimer = setInterval(paintClock, 200);
            }
            return;
        }
        if (room.phase === "tap" || room.phase === "tap-result") {
            renderCoop(room);
            if (!stopTimer) {
                stopTimer = setInterval(paintClock, 200);
            }
            return;
        }
        if (room.phase === "ranking") {
            liveRoom = room;
            showRanking();
            return;
        }
        const mode = room.mode || roomMode;
        if (room.phase === "board") {
            await ensureRound("goldenbell");
            if (epoch !== roomEpoch) {
                return;
            }
            showBoard(room);
            return;
        }
        if (room.phase === "question" && !room.startedAt && mode !== "goldenbell") {
            return;
        }
        const round = await ensureRound(roundModeOf(mode));
        if (epoch !== roomEpoch) {
            return;
        }
        liveRoom = room;
        const question = round.find((item) => item.id === room.questionId) || round[0];
        const soundKey = `${room.questionId}`;
        if (room.phase === "result") {
            // 정답자가 한 명도 없으면 아쉬운 소리, 아니면 밝은 소리.
            const marks = history.get(room.questionId);
            const nobodyRight = Boolean(marks && marks.size > 0 && ![...marks.values()].some(Boolean));
            playResult(soundKey, nobodyRight ? "wrong" : "sting");
            showResult(room, question);
            return;
        }
        setScene("question", soundKey);
        showQuestion(room, question);
    }, (error) => {
        showStatus(toKoreanError(error), true);
    });
}

function showRoom(code) {
    roomCode = code;
    localStorage.setItem(ROOM_KEY, code);
    codeText.textContent = code;
    drawRoomQr(code);
    createButton.hidden = true;
    modePicker.hidden = true;
    status.hidden = true;
    roomSection.hidden = false;
    watchPlayers(code);
    watchAnswers(code);
    watchResults(code);
    watchTaps(code);
    watchAssignments(code);
    watchRoom(code);
}

async function beginRound() {
    if (startTask || questionOpened || ["question", "result", "board", "ranking", "assign"].includes(liveRoom?.phase)) {
        return;
    }
    const mode = liveRoom?.mode || roomMode;
    questionOpened = true;
    startButton.disabled = true;
    startTask = (async () => {
        if (mode === "roulette") {
            await spinRoulette();
            return;
        }
        if (mode === "assign") {
            await dealToPlayers();
            return;
        }
        if (mode === "coop-tap") {
            ensureTapAudio();
            const rules = stages.find((item) => item.mode === "coop-tap")?.rules || {};
            coopClosing = false;
            lastTapTotal = 0;
            await updateDoc(doc(db, "rooms", roomCode), {
                phase: "tap",
                timeLimitSec: limitFor(Number(rules.timeLimitSec || 20)),
                targetCount: Number(rules.targetCount || 100),
                startedAt: serverTimestamp()
            });
            return;
        }
        if (mode === "goldenbell") {
            await ensureRound("goldenbell");
            await updateDoc(doc(db, "rooms", roomCode), {
                phase: "board",
                openedIds: []
            });
            return;
        }
        speedRound = await ensureRound(roundModeOf(mode));
        const opening = speedRound[0];
        currentQuestion = opening;
        await updateDoc(doc(db, "rooms", roomCode), roomQuestionPatch(opening, 0));
    })();
    try {
        await startTask;
    } catch (error) {
        questionOpened = false;
        showStatus(toKoreanError(error), true);
        startButton.disabled = false;
    } finally {
        startTask = null;
    }
}

async function createRoom() {
    const useFile = fileRound !== null;
    // 파일로 시작하면 속도 퀴즈 방식(빨리 맞힐수록 높은 점수, 탈락 없음)으로 진행한다.
    const mode = useFile ? "speed" : selectedMode;
    if (!useFile && !PLAIN_MODES.includes(selectedMode) && !bundleSelect.value) {
        showStatus("고를 묶음이 없습니다. 다른 모드나 과목을 골라 주세요.", true);
        return;
    }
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
            roomMode = mode;
            const plainMode = !useFile && PLAIN_MODES.includes(selectedMode);
            roomBundleId = useFile ? FILE_BUNDLE : (plainMode ? null : (bundleSelect.value || null));
            roomRoundIds = useFile || plainMode || selectedMode === "assign" ? [] : buildRoundIds(audienceBundles(), selectedMode, roomBundleId);

            roundQuestions = null;
            roundMode = null;
            roundBundleId = null;
            roundKey = "";
            speedRound = null;
            await updateDoc(roomRef, {
                mode,
                audience: selectedAudience,
                theme: normalizeTheme({ ...chosenTheme, title: titleInput.value }),
                teamMode: chosenTeamMode,
                ...(Number(timeLimitSelect.value) > 0 ? { timeLimitChoice: Number(timeLimitSelect.value) } : {}),
                ...(streakCheck.checked ? { streakBonus: true } : {}),
                ...(chosenTeamMode === "none" ? {} : { teamCount: Number(teamSetupCount.value) }),
                ...(roomBundleId ? { bundleId: roomBundleId } : {}),
                ...(roomRoundIds.length ? { roundIds: roomRoundIds } : {})
            });
            if (chosenTeamMode !== "none") {
                teamCountSelect.value = teamSetupCount.value;
            }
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
    const createdAtMs = snapshot.data().createdAt?.toMillis?.();
    if (Number.isFinite(createdAtMs) && Date.now() - createdAtMs > ROOM_RESTORE_MS) {
        localStorage.removeItem(ROOM_KEY);
        return false;
    }
    // 파일로 만든 방은 정답이 이 브라우저 메모리에만 있다. 새로 고친 뒤에는 이어서 채점할 수 없다.
    if (snapshot.data().bundleId === FILE_BUNDLE && !fileRound) {
        localStorage.removeItem(ROOM_KEY);
        showStatus("파일로 만든 방은 새로 고치면 이어갈 수 없습니다. 새 방을 만들고 문항 파일을 다시 불러와 주세요.", true);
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
        return "교사 구글 로그인이 꺼져 있습니다. Firebase 콘솔의 Authentication에서 Google을 켜 주세요.";
    }
    if (error.code === "auth/popup-closed-by-user") {
        return "로그인을 마치지 않았습니다. 다시 눌러 주세요.";
    }
    if (error.code === "auth/unauthorized-domain") {
        return "이 주소에서는 구글 로그인을 쓸 수 없습니다. Firebase 콘솔의 승인된 도메인을 확인해 주세요.";
    }
    if (error.code === "permission-denied") {
        return "권한이 없습니다. 교사 인증(teacher.me.kr)을 마친 계정인지 확인해 주세요. 방금 인증했다면 로그아웃 후 다시 로그인해 보세요.";
    }
    if (!error.code && error.message) {
        return error.message;
    }
    return error.code
        ? `연결에 실패했습니다. (${error.code})`
        : "연결에 실패했습니다. 인터넷 연결을 확인해 주세요.";
}

function isTeacher(user) {
    return Boolean(user?.providerData.some((provider) => provider.providerId === "google.com"));
}

async function prepareTeacher(user) {
    hostUid = user.uid;
    answerKey = {};
    await loadBundles();
}

onAuthStateChanged(auth, async (user) => {
    if (!isTeacher(user)) {
        loginButton.hidden = false;
        createButton.hidden = true;
        showStatus(user ? "교사 구글 계정으로 로그인해 주세요." : "교사 계정으로 로그인해 주세요.");
        return;
    }

    try {
        if (!await checkTeacherFresh(db, user)) {
            loginButton.hidden = false;
            createButton.hidden = true;
            modePicker.hidden = true;
            showStatus(`${user.email} 계정은 교사 인증이 되어 있지 않습니다. teacher.me.kr에서 교사 인증을 마친 뒤 다시 로그인해 주세요.`, true);
            return;
        }
    } catch (error) {
        showStatus(toKoreanError(error), true);
        return;
    }
    loginButton.hidden = true;
    try {
        await prepareTeacher(user);
        const restored = await restoreRoom(user.uid);
        if (!restored) {
            showStatus("방을 만들면 코드가 나타납니다.");
            modePicker.hidden = false;
            createButton.hidden = false;
        }
    } catch (error) {
        showStatus(toKoreanError(error), true);
        modePicker.hidden = false;
        createButton.hidden = false;
    }
});

function audienceBundles() {
    return bundles.filter((item) => {
        const audience = item.audience || "teacher";
        if (selectedAudience === "school") {
            // 중고등 교과 메뉴에는 교과 묶음만 나온다. 과목을 고르면 그 과목만.
            if (item.mode === "assign") {
                return audience === "all" || audience === "school";
            }
            return audience === "school"
                && levelsOf(item).includes(selectedLevel)
                && (selectedSubject === "all" || item.subject === selectedSubject);
        }
        return audience === "all" || audience === selectedAudience;
    });
}

function levelsOf(item) {
    return Array.isArray(item.levels) && item.levels.length ? item.levels : ["middle"];
}

function fillSubjects() {
    // 이 학교급 전용 과목을 먼저, 중·고 공통 과목(예체능·기술가정)을 뒤에 둔다.
    const listed = bundles.filter((item) => item.audience === "school" && item.subject && levelsOf(item).includes(selectedLevel));
    const subjects = [...new Set([
        ...listed.filter((item) => levelsOf(item).length === 1),
        ...listed.filter((item) => levelsOf(item).length > 1)
    ].map((item) => item.subject))];
    subjectSelect.replaceChildren();
    const all = document.createElement("option");
    all.value = "all";
    all.textContent = "전체 과목";
    subjectSelect.append(all);
    subjects.forEach((subject) => {
        const option = document.createElement("option");
        option.value = subject;
        option.textContent = subject;
        subjectSelect.append(option);
    });
    subjectSelect.value = subjects.includes(selectedSubject) ? selectedSubject : "all";
    selectedSubject = subjectSelect.value;
}

// 고른 대상과 과목에 묶음이 없는 문제 모드는 숨긴다.
function refreshModeButtons() {
    const available = new Set(audienceBundles().map((item) => item.mode));
    Object.entries(MODE_BUTTONS).forEach(([mode, button]) => {
        button.hidden = (HIDDEN_MODES[selectedAudience] || []).includes(mode)
            || (!PLAIN_MODES.includes(mode) && !available.has(mode));
    });
    if (MODE_BUTTONS[selectedMode]?.hidden) {
        const first = Object.keys(MODE_BUTTONS).find((mode) => !MODE_BUTTONS[mode].hidden);
        if (first) {
            selectMode(first);
            return false;
        }
    }
    return true;
}

function selectAudience(audience) {
    if (bundleSelect.value) {
        bundleChoice[`${selectedAudience}:${selectedMode}`] = bundleSelect.value;
    }
    selectedAudience = audience;
    audienceTeacherButton.setAttribute("aria-pressed", String(audience === "teacher"));
    audienceStudentButton.setAttribute("aria-pressed", String(audience === "student"));
    audienceSchoolButton.setAttribute("aria-pressed", String(audience === "school"));
    subjectLabel.hidden = audience !== "school";
    subjectSelect.hidden = audience !== "school";
    levelLabel.hidden = audience !== "school";
    levelSelect.hidden = audience !== "school";
    if (!refreshModeButtons()) {
        return;
    }
    if (bundles.length) {
        fillBundles();
    }
}

// 모드마다 한 줄 설명. 방 만들기 화면의 모드 버튼 아래에 보인다.
const MODE_HINTS = {
    speed: "선택지를 골라 답해요. 빨리 맞힐수록 점수가 높고, 틀려도 탈락하지 않아요.",
    goldenbell: "틀리면 탈락해요. 끝까지 남은 학생이 우승이에요.",
    roulette: "룰렛을 돌려 미션을 뽑아요. 활동을 시작하거나 벌칙·보상을 정할 때 좋아요.",
    "coop-tap": "모두가 휴대폰을 눌러 제한 시간 안에 목표 횟수를 함께 채워요.",
    balance: "정답 없이 두 선택지 중 하나를 골라요. 결과 분포를 같이 보며 이야기하기 좋아요.",
    estimate: "숫자로 답해요. 정답에 가까울수록 점수가 높아요.",
    timer: "목표 시간에 맞춰 멈춰요. 가장 가깝게 멈춘 사람이 이겨요.",
    chosung: "초성과 설명을 보고 단어를 직접 입력해요. 빨리 맞힐수록 유리해요.",
    assign: "학생에게 역할이나 미션을 무작위로 나눠요. 각자 휴대폰에서만 보여요."
};
const modeHint = document.getElementById("mode-hint");
function showModeHint() {
    modeHint.textContent = MODE_HINTS[selectedMode] || "";
    modeHint.hidden = !modeHint.textContent;
}

function selectMode(mode) {
    if (bundleSelect.value) {
        bundleChoice[`${selectedAudience}:${selectedMode}`] = bundleSelect.value;
    }
    selectedMode = mode;
    Object.entries(MODE_BUTTONS).forEach(([key, button]) => {
        button.setAttribute("aria-pressed", String(key === mode));
    });
    showModeHint();
    if (bundles.length) {
        fillBundles();
    }
}

async function loadBundles() {
    const [storedGameSet, storedQuestions] = await Promise.all([
        loadStoredGameSet(db).catch(() => null),
        loadStoredQuestions(db).catch(() => null)
    ]);
    const gameSet = storedGameSet || await fetch("/data/game-set.json", { cache: "no-store" }).then((response) => response.json());
    let questions = storedQuestions?.length
        ? storedQuestions
        : await fetch("/data/questions.json", { cache: "no-store" }).then((response) => response.json());
    // 추가 자료를 합친다. 같은 id가 이미 있으면 기존 것을 둔다.
    const extras = await Promise.all(EXTRA_FILES.map((path) => fetch(path, { cache: "no-store" })
        .then((response) => (response.ok ? response.json() : null))
        .catch(() => null)));
    extras.filter(Boolean).forEach((extra) => {
        const bundleIds = new Set((gameSet.bundles || []).map((item) => item.id));
        gameSet.bundles = [...(gameSet.bundles || []), ...(extra.bundles || []).filter((item) => !bundleIds.has(item.id))];
        const stageModes = new Set((gameSet.stages || []).map((item) => item.mode));
        gameSet.stages = [...(gameSet.stages || []), ...(extra.stages || []).filter((item) => !stageModes.has(item.mode))];
        const questionIds = new Set(questions.map((item) => item.id));
        questions = [...questions, ...(extra.questions || []).filter((item) => !questionIds.has(item.id))];
    });
    useStoredCatalog(gameSet, questions);
    bundles = gameSet.bundles || [];
    stages = gameSet.stages || [];
    gameTeamCount = Number(gameSet.teamCount || 0);
    if ([0, 2, 3, 4].includes(gameTeamCount)) {
        teamCountSelect.value = String(gameTeamCount);
    }
    fillSubjects();
    if (refreshModeButtons()) {
        fillBundles();
    }
}

async function drawRoomQr(code) {
    const module = await import("https://cdn.jsdelivr.net/npm/qrcode@1.5.4/+esm");
    const QRCode = module.default || module;
    const joinUrl = `${location.origin}/join.html?code=${code}`;
    await QRCode.toCanvas(qrImage, joinUrl, { width: 180, margin: 1 });
    qrImage.hidden = false;
}

function fillBundles() {
    const plain = PLAIN_MODES.includes(selectedMode);
    bundleLabel.hidden = plain;
    bundleSelect.hidden = plain;
    if (plain) {
        return;
    }
    const list = audienceBundles().filter((item) => item.mode === selectedMode);
    bundleLabel.textContent = selectedMode === "assign" ? "뽑을 목록" : "문제 묶음";
    bundleSelect.replaceChildren();
    if (selectedMode !== "assign" && list.length) {
        const randomOption = document.createElement("option");
        randomOption.value = "random";
        randomOption.textContent = `랜덤 ${ROUND_SIZE[selectedMode] || ""}문제`;
        bundleSelect.append(randomOption);
    }
    list.forEach((item) => {
        const option = document.createElement("option");
        option.value = item.id;
        if (selectedMode === "assign") {
            option.textContent = `${item.title} ${(item.items || []).length}개`;
        } else {
            const limit = ROUND_SIZE[item.mode];
            const total = (item.questionIds || []).length;
            const count = limit && total > limit ? limit : total;
            option.textContent = `${item.subject && selectedSubject === "all" ? `${item.subject} · ` : ""}${item.title} ${count}문제`;
        }
        bundleSelect.append(option);
    });
    const saved = bundleChoice[`${selectedAudience}:${selectedMode}`];
    if (saved && [...bundleSelect.options].some((option) => option.value === saved)) {
        bundleSelect.value = saved;
    }
}

async function openNumber(question) {
    if (openingNumber || (liveRoom?.openedIds || []).includes(question.id)) {
        return;
    }
    openingNumber = true;
    try {
        const openedIds = [...(liveRoom?.openedIds || []), question.id];
        await updateDoc(doc(db, "rooms", roomCode), {
            ...roomQuestionPatch(question, question.number - 1),
            openedIds
        });
    } catch (error) {
        showStatus(toKoreanError(error), true);
    } finally {
        openingNumber = false;
    }
}

function watchAssignments(code) {
    stopAssignments?.();
    stopAssignments = onSnapshot(collection(db, "rooms", code, "assignments"), (snapshot) => {
        assignDocs = snapshot.docs;
        if (liveRoom?.phase === "assign") {
            renderAssign(liveRoom);
        }
    }, (error) => {
        showStatus(toKoreanError(error), true);
    });
}

function assignBundle(room = liveRoom) {
    return bundles.find((item) => item.id === (room?.bundleId || roomBundleId));
}

// 참가자마다 assignments/{uid} 문서 하나. 다른 참가자의 비밀 미션은 읽을 수 없다.
async function dealToPlayers() {
    if (dealTask) {
        return dealTask;
    }
    const bundle = assignBundle();
    if (!bundle?.items?.length) {
        throw new Error("뽑을 목록이 없습니다.");
    }
    const ids = playerDocs.map((player) => player.id);
    if (!ids.length) {
        throw new Error("참가자가 아직 없습니다.");
    }
    dealAgainButton.disabled = true;
    dealTask = (async () => {
        const dealt = dealAssignments(ids, hasTeams() ? liveRoom.teams : null, bundle.items);
        const round = Number(liveRoom?.assignRound || 0) + 1;
        const batch = writeBatch(db);
        Object.entries(dealt).forEach(([id, text]) => {
            batch.set(doc(db, "rooms", roomCode, "assignments", id), { text, kind: bundle.kind || "role", round });
        });
        await batch.commit();
        await updateDoc(doc(db, "rooms", roomCode), {
            phase: "assign",
            assignKind: bundle.kind || "role",
            assignTitle: bundle.title || "역할",
            assignRound: round
        });
    })();
    try {
        await dealTask;
    } finally {
        dealTask = null;
        dealAgainButton.disabled = false;
    }
}

function renderAssign(room) {
    startButton.hidden = true;
    questionSection.hidden = true;
    boardSection.hidden = true;
    rankingSection.hidden = true;
    revealButton.hidden = true;
    nextButton.hidden = true;
    backButton.hidden = true;
    rouletteSection.hidden = true;
    coopSection.hidden = true;
    spinAgainButton.hidden = true;
    roster.hidden = false;
    assignSection.hidden = false;
    dealAgainButton.hidden = false;
    const secret = room.assignKind === "secret";
    const bundle = assignBundle(room);
    const current = assignDocs.filter((item) => item.data().round === room.assignRound);
    assignTitle.textContent = room.assignTitle || "역할·미션 뽑기";
    assignList.replaceChildren();
    if (secret) {
        // 비밀 미션은 큰 화면에 내용을 띄우지 않는다.
        assignNote.textContent = `${current.length}명에게 비밀 미션을 보냈어요. 각자 휴대폰에서만 보입니다.`;
        return;
    }
    assignNote.textContent = "마음에 안 들면 이름 옆 바꾸기를 누릅니다.";
    const rows = current
        .map((item) => ({ id: item.id, text: item.data().text, team: Number(room.teams?.[item.id] || 0), nickname: nicknameOf(item.id) }))
        .filter((row) => row.nickname)
        .sort((left, right) => left.team - right.team || left.nickname.localeCompare(right.nickname, "ko"));
    let lastTeam = null;
    rows.forEach((row) => {
        if (hasTeams(room) && row.team !== lastTeam) {
            lastTeam = row.team;
            const heading = document.createElement("li");
            heading.className = "assign-team";
            heading.textContent = row.team ? teamLabel(room?.teamNames, row.team) : "모둠 없음";
            assignList.append(heading);
        }
        const item = document.createElement("li");
        const label = document.createElement("span");
        label.textContent = `${row.nickname} · ${row.text}`;
        const change = document.createElement("button");
        change.type = "button";
        change.className = "secondary";
        change.textContent = "바꾸기";
        change.addEventListener("click", () => {
            setDoc(doc(db, "rooms", roomCode, "assignments", row.id), {
                text: nextItem(row.text, bundle?.items),
                kind: "role",
                round: room.assignRound
            }).catch((error) => showStatus(toKoreanError(error), true));
        });
        item.append(label, change);
        assignList.append(item);
    });
}

function watchTaps(code) {
    stopTaps?.();
    stopTaps = onSnapshot(collection(db, "rooms", code, "taps"), (snapshot) => {
        tapDocs = snapshot.docs;
        if (liveRoom?.phase === "tap" || liveRoom?.phase === "tap-result") {
            renderCoop(liveRoom);
        }
    }, (error) => {
        showStatus(toKoreanError(error), true);
    });
}

function stopRoomWatchers() {
    stopPlayers?.();
    stopPlayers = null;
    stopAnswers?.();
    stopAnswers = null;
    stopResults?.();
    stopResults = null;
    stopRoom?.();
    stopRoom = null;
    stopTaps?.();
    stopTaps = null;
    stopAssignments?.();
    stopAssignments = null;
    if (stopTimer) {
        clearInterval(stopTimer);
        stopTimer = null;
    }
}

async function resetRoom() {
    stopAll();
    const code = roomCode;
    resetButton.disabled = true;
    stopRoomWatchers();
    localStorage.removeItem(ROOM_KEY);
    roomCode = null;
    liveRoom = null;
    questionOpened = false;
    nextTask = null;
    scoredQuestionId = null;
    currentQuestion = null;
    playerDocs = [];
    answerDocs = [];
    resultsById = new Map();
    history.clear();
    historyOrder.length = 0;
    roomBundleId = null;
    roomRoundIds = null;
    roundQuestions = null;
    roundMode = null;
    roundBundleId = null;
    roundKey = "";
    speedRound = null;
    tapDocs = [];
    assignDocs = [];
    coopClosing = false;
    lastTapTotal = 0;
    startButton.disabled = false;
    roomSection.hidden = true;
    modePicker.hidden = false;
    createButton.hidden = false;
    createButton.disabled = false;
    showStatus("새 방을 만들 수 있습니다.");
    try {
        if (code) {
            await deleteDoc(doc(db, "rooms", code));
        }
    } catch (error) {
        showStatus(toKoreanError(error), true);
    } finally {
        resetButton.disabled = false;
    }
}

Object.assign(MODE_BUTTONS, {
    speed: modeSpeedButton,
    goldenbell: modeGoldenButton,
    chosung: modeChosungButton,
    balance: modeBalanceButton,
    estimate: modeEstimateButton,
    timer: modeTimerButton,
    roulette: modeRouletteButton,
    "coop-tap": modeCoopButton,
    assign: modeAssignButton
});
showModeHint();

loginButton.addEventListener("click", () => {
    signInWithPopup(auth, new GoogleAuthProvider())
        .catch((error) => showStatus(toKoreanError(error), true));
});

presentButton.addEventListener("click", () => {
    if (document.fullscreenElement) {
        document.exitFullscreen();
        return;
    }
    document.documentElement.requestFullscreen()
        .catch(() => showStatus("이 화면에서는 전체 화면을 열 수 없습니다.", true));
});

document.addEventListener("fullscreenchange", () => {
    const presenting = Boolean(document.fullscreenElement);
    document.body.classList.toggle("presenting", presenting);
    presentButton.textContent = presenting ? "발표 끄기" : "발표";
});

function renderTeamMode() {
    Object.entries(teamModeButtons).forEach(([key, button]) => {
        button.setAttribute("aria-pressed", String(key === chosenTeamMode));
    });
    const on = chosenTeamMode !== "none";
    teamSetupLabel.hidden = !on;
    teamSetupCount.hidden = !on;
    teamHint.textContent = TEAM_HINTS[chosenTeamMode];
    teamHint.hidden = !on;
}
Object.entries(teamModeButtons).forEach(([key, button]) => {
    button.addEventListener("click", () => {
        chosenTeamMode = key;
        renderTeamMode();
    });
});
renderTeamMode();

// 수업 프리셋: 모드·제한 시간·모둠을 한 번에 채운다. 그 뒤 하나라도 직접 바꾸면 선택 표시가 풀린다.
const presetList = document.getElementById("preset-list");
const presetHint = document.getElementById("preset-hint");
function clearPreset() {
    presetList.querySelectorAll("button").forEach((button) => button.setAttribute("aria-pressed", "false"));
    presetHint.hidden = true;
}
function applyPreset(id) {
    const settings = presetSettings(id);
    if (!settings) {
        return;
    }
    selectMode(settings.mode);
    chosenTeamMode = settings.teamMode;
    teamSetupCount.value = String(settings.teamCount);
    timeLimitSelect.value = String(settings.timeLimitSec);
    streakCheck.checked = settings.streakBonus;
    renderTeamMode();
    presetList.querySelectorAll("button").forEach((button) => {
        button.setAttribute("aria-pressed", String(button.dataset.preset === id));
    });
    presetHint.textContent = PRESETS.find((preset) => preset.id === id).hint;
    presetHint.hidden = false;
}
PRESETS.forEach((preset) => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.preset = preset.id;
    button.setAttribute("aria-pressed", "false");
    button.textContent = preset.name;
    button.addEventListener("click", () => applyPreset(preset.id));
    presetList.append(button);
});
[...Object.values(MODE_BUTTONS), ...Object.values(teamModeButtons)].forEach((button) => button.addEventListener("click", clearPreset));
timeLimitSelect.addEventListener("change", clearPreset);
streakCheck.addEventListener("change", clearPreset);
teamSetupCount.addEventListener("change", clearPreset);

function renderSwatches() {
    swatchBox.replaceChildren(...THEMES.map((theme) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "swatch";
        button.style.setProperty("--swatch", theme.sky);
        button.setAttribute("aria-pressed", String(theme.id === chosenTheme.id));
        button.textContent = theme.name;
        button.addEventListener("click", () => {
            chosenTheme = { ...chosenTheme, id: theme.id };
            applyTheme(chosenTheme, null, roomLogoEl);
            renderSwatches();
        });
        return button;
    }));
}

titleInput.addEventListener("input", () => {
    roomTitleEl.textContent = normalizeTheme({ title: titleInput.value }).title;
    roomTitleEl.hidden = !roomTitleEl.textContent;
});
renderSwatches();

function renderFonts() {
    fontRow.replaceChildren(...FONTS.map((font) => {
        const button = document.createElement("button");
        button.type = "button";
        button.style.fontFamily = font.family;
        button.setAttribute("aria-pressed", String(font.id === chosenTheme.font));
        button.textContent = font.name;
        button.addEventListener("click", () => {
            chosenTheme = { ...chosenTheme, font: font.id };
            applyTheme(chosenTheme, null, roomLogoEl);
            renderFonts();
        });
        return button;
    }));
}
renderFonts();

logoInput.addEventListener("change", async () => {
    const file = logoInput.files[0];
    logoStatus.textContent = "";
    if (!file) {
        return;
    }
    try {
        chosenTheme = { ...chosenTheme, logo: await compressLogo(file) };
        applyTheme(chosenTheme, null, roomLogoEl);
        roomLogoEl.closest(".room-head").hidden = false;
        logoClear.hidden = false;
    } catch (error) {
        logoStatus.textContent = error.message;
    }
    logoInput.value = "";
});
logoClear.addEventListener("click", () => {
    chosenTheme = { ...chosenTheme, logo: "" };
    applyTheme(chosenTheme, null, roomLogoEl);
    logoClear.hidden = true;
});

createButton.addEventListener("click", () => {
    createRoom();
});

assignTeamsButton.addEventListener("click", () => {
    const teamCount = Number(teamCountSelect.value);
    const teams = teamCount >= 2 ? dealTeams(playerDocs.map((player) => player.id), teamCount) : {};
    updateDoc(doc(db, "rooms", roomCode), { teamCount, teams })
        .catch((error) => showStatus(toKoreanError(error), true));
});

suggestNamesButton.addEventListener("click", () => {
    const inputs = [...teamNameList.querySelectorAll("input")];
    suggestTeamNames(inputs.length).forEach((name, index) => {
        inputs[index].value = name;
    });
    saveTeamNames();
});

publishButton.addEventListener("click", () => {
    const revealedAnswers = [...reviewList.querySelectorAll("input:checked")]
        .map((box) => box.value)
        .filter((text) => canPublishText(text))
        .slice(0, 20);
    updateDoc(doc(db, "rooms", roomCode), { revealedAnswers })
        .catch((error) => showStatus(toKoreanError(error), true));
});

resetButton.addEventListener("click", () => {
    resetRoom();
});

addTimeButton.addEventListener("click", addTime);
closeNowButton.addEventListener("click", closeNow);
skipButton.addEventListener("click", skipQuestion);
prevButton.addEventListener("click", goBackQuestion);
exportCsvButton.addEventListener("click", exportResultsCsv);
document.getElementById("announce-open").addEventListener("click", openAnnounce);
announceNext.addEventListener("click", revealNextRank);
document.getElementById("announce-close").addEventListener("click", closeAnnounce);
document.addEventListener("keydown", (event) => {
    if (announceSection.hidden) {
        return;
    }
    if (event.key === "Escape") {
        closeAnnounce();
    } else if (event.key === " " || event.key === "ArrowRight") {
        event.preventDefault();
        revealNextRank();
    }
});

reviewToggle.addEventListener("click", () => {
    const opening = reviewTable.hidden;
    if (opening) {
        renderPlayerReview();
    }
    reviewTable.hidden = !opening;
    reviewToggle.textContent = opening ? "문항별 결과 숨기기" : "문항별 결과 보기";
});

document.getElementById("leave-room").addEventListener("click", () => {
    resetRoom();
});

audienceTeacherButton.addEventListener("click", () => {
    selectAudience("teacher");
});

audienceStudentButton.addEventListener("click", () => {
    selectAudience("student");
});

modeSpeedButton.addEventListener("click", () => {
    selectMode("speed");
});

modeGoldenButton.addEventListener("click", () => {
    selectMode("goldenbell");
});

modeRouletteButton.addEventListener("click", () => {
    selectMode("roulette");
});

modeCoopButton.addEventListener("click", () => {
    selectMode("coop-tap");
});

modeBalanceButton.addEventListener("click", () => {
    selectMode("balance");
});

modeEstimateButton.addEventListener("click", () => {
    selectMode("estimate");
});

modeTimerButton.addEventListener("click", () => {
    selectMode("timer");
});

spinAgainButton.addEventListener("click", () => {
    spinRoulette().catch((error) => showStatus(toKoreanError(error), true));
});

bundleSelect.addEventListener("change", () => {
    bundleChoice[`${selectedAudience}:${selectedMode}`] = bundleSelect.value;
});

levelSelect.addEventListener("change", () => {
    selectedLevel = levelSelect.value;
    fillSubjects();
    if (refreshModeButtons()) {
        fillBundles();
    }
});

subjectSelect.addEventListener("change", () => {
    selectedSubject = subjectSelect.value;
    if (refreshModeButtons()) {
        fillBundles();
    }
});

audienceSchoolButton.addEventListener("click", () => {
    selectAudience("school");
});

modeChosungButton.addEventListener("click", () => {
    selectMode("chosung");
});

modeAssignButton.addEventListener("click", () => {
    selectMode("assign");
});

dealAgainButton.addEventListener("click", () => {
    dealToPlayers().catch((error) => showStatus(toKoreanError(error), true));
});

startButton.addEventListener("click", () => {
    beginRound();
});

nextButton.addEventListener("click", () => {
    if (nextTask || !liveRoom || liveRoom.phase !== "result" || (liveRoom.mode || roomMode) === "goldenbell") {
        return;
    }
    const finishedId = liveRoom.questionId;
    nextButton.disabled = true;
    nextTask = goToNextQuestion(finishedId)
        .catch((error) => showStatus(toKoreanError(error), true))
        .finally(() => {
            nextTask = null;
            nextButton.disabled = false;
        });
});

revealButton.addEventListener("click", () => {
    if (!liveRoom || liveRoom.phase !== "question" || scoreTask || scoredQuestionId === liveRoom.questionId) {
        return;
    }
    const room = liveRoom;
    revealButton.disabled = true;
    scoreTask = writeScores(room)
        .catch((error) => showStatus(toKoreanError(error), true))
        .finally(() => {
            scoreTask = null;
            revealButton.disabled = false;
        });
});

backButton.addEventListener("click", () => {
    updateDoc(doc(db, "rooms", roomCode), { phase: "board" })
        .catch((error) => showStatus(toKoreanError(error), true));
});


// ---------- 문항 파일 불러오기 ----------

function showFileStatus(lines, isError = false) {
    fileStatus.textContent = lines.join("\n");
    fileStatus.style.whiteSpace = "pre-line";
    fileStatus.classList.toggle("error", isError);
}

function setFileRound(next) {
    fileRound = next;
    fileClearButton.hidden = next === null;
    bundleSelect.disabled = next !== null;
    if (next === null) {
        fileInput.value = "";
    }
}

fileInput.addEventListener("change", async () => {
    const picked = fileInput.files?.[0];
    if (!picked) {
        return;
    }
    setFileRound(null);
    try {
        const result = parseQuestionFile(await picked.text());
        if (!result.ok) {
            fileInput.value = "";
            showFileStatus(["이 파일은 쓸 수 없습니다.", ...result.errors], true);
            return;
        }
        if (result.file.theme) {
            chosenTheme = { ...result.file.theme };
            titleInput.value = chosenTheme.title;
            applyTheme(chosenTheme, roomTitleEl, roomLogoEl);
            renderSwatches();
            renderFonts();
            logoClear.hidden = !chosenTheme.logo;
        }
        const round = toRound(result.file);
        setFileRound({ title: result.file.title, settings: result.file.settings, ...round });
        const { timeLimitSec, maxPoints } = result.file.settings;
        showFileStatus([
            `「${result.file.title}」 ${round.questions.length}문항을 불러왔습니다.`,
            `속도 퀴즈 방식으로 진행합니다. 제한 시간 ${timeLimitSec}초, 빨리 맞힐수록 100~${maxPoints}점, 틀리면 0점, 탈락 없음.`,
            "정답은 이 브라우저에만 있습니다. 방을 만든 뒤 새로 고치면 파일을 다시 불러와야 합니다."
        ]);
    } catch (error) {
        fileInput.value = "";
        showFileStatus([`파일을 읽지 못했습니다: ${error.message}`], true);
    }
});

fileClearButton.addEventListener("click", () => {
    setFileRound(null);
    showFileStatus([]);
});

// 소리 켜기/끄기 (큰 화면 전용, 선택은 이 브라우저에 기억된다)
const soundToggle = document.getElementById("sound-toggle");
function paintSoundToggle() {
    const off = isMuted();
    soundToggle.textContent = off ? "소리 꺼짐" : "소리 켜짐";
    soundToggle.setAttribute("aria-pressed", String(!off));
}
soundToggle.addEventListener("click", () => setMuted(!isMuted()));
onMuteChange(paintSoundToggle);
paintSoundToggle();
