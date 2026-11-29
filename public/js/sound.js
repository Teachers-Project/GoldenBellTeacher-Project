// 큰 화면(host)에서만 쓰는 소리. 학생 휴대폰은 조용하다.
const KEY = "classbell.sound";
const FILES = {
    lobby: { src: "audio/lobby.mp3", loop: true, volume: 0.35 },
    question: { src: "audio/question.mp3", loop: true, volume: 0.4 },
    countdown: { src: "audio/countdown.mp3", loop: false, volume: 0.8 },
    sting: { src: "audio/sting.mp3", loop: false, volume: 0.8 },
    announce: { src: "audio/announce.mp3", loop: false, volume: 0.8 }
};

const audios = {};
let muted = readMuted();
let current = null;      // 지금 흐르는 배경 장면 이름
let currentKey = null;   // 같은 장면을 다시 시작할지 가려내는 값
let countdownKey = null;
let countdownOffset = 0;
let retryBound = false;
const listeners = new Set();

function readMuted() {
    try {
        return localStorage.getItem(KEY) === "off";
    } catch {
        return false;
    }
}

function get(name) {
    if (!audios[name]) {
        const spec = FILES[name];
        const el = new Audio(spec.src);
        el.loop = spec.loop;
        el.preload = "auto";
        el.volume = spec.volume;
        audios[name] = el;
    }
    return audios[name];
}

function stopOne(name) {
    const el = audios[name];
    if (el) {
        el.pause();
        el.currentTime = 0;
        el.volume = FILES[name].volume;
    }
}

function play(name, offset = 0) {
    if (muted) {
        return;
    }
    const el = get(name);
    try {
        el.currentTime = offset;
    } catch {
        // 메타데이터 전이면 처음부터 재생된다.
    }
    const result = el.play();
    if (result?.catch) {
        // 첫 클릭 전이라 브라우저가 막으면, 다음 클릭에서 다시 시도한다.
        result.catch(() => bindRetry());
    }
}

function bindRetry() {
    if (retryBound) {
        return;
    }
    retryBound = true;
    const again = () => {
        retryBound = false;
        window.removeEventListener("pointerdown", again, true);
        window.removeEventListener("keydown", again, true);
        if (current && FILES[current] && !muted) {
            play(current);
        }
    };
    window.addEventListener("pointerdown", again, true);
    window.addEventListener("keydown", again, true);
}

function emit() {
    listeners.forEach((fn) => fn(muted));
}

// 배경 장면: "lobby" | "question" | "none". 같은 key면 다시 시작하지 않는다.
export function setScene(name, key = name) {
    const next = name === "none" ? null : name;
    if (next === current && key === currentKey) {
        return;
    }
    if (current && current !== next) {
        stopOne(current);
    }
    if (next && next === current) {
        stopOne(next);
    }
    if (!next || next !== "question") {
        stopOne("countdown");
        countdownKey = null;
    }
    current = next;
    currentKey = key;
    if (next) {
        play(next);
    }
}

// 남은 5초 카운트다운. 문제 하나에 한 번만 울리고 배경음은 낮춘다.
export function startCountdown(key, secondsLeft) {
    if (countdownKey === key) {
        return;
    }
    countdownKey = key;
    countdownOffset = Math.max(0, 6 - secondsLeft);
    if (current === "question" && audios.question) {
        audios.question.volume = FILES.question.volume * 0.35;
    }
    play("countdown", countdownOffset);
}

// 문제가 끝났을 때: 배경음을 끄고 효과음 한 번.
export function playResult(key) {
    if (current === "result" && currentKey === key) {
        return;
    }
    setScene("none");
    current = "result";
    currentKey = key;
    stopOne("sting");
    play("sting");
}

export function playAnnounce() {
    setScene("none");
    stopOne("announce");
    play("announce");
}

export function stopAll() {
    setScene("none");
    stopOne("sting");
    stopOne("announce");
    current = null;
    currentKey = null;
}

export function isMuted() {
    return muted;
}

export function setMuted(value) {
    muted = Boolean(value);
    try {
        localStorage.setItem(KEY, muted ? "off" : "on");
    } catch {
        // 저장이 막혀도 이번 화면에서는 동작한다.
    }
    if (muted) {
        Object.keys(audios).forEach(stopOne);
    } else if (current && FILES[current]) {
        play(current);
    }
    emit();
}

export function onMuteChange(fn) {
    listeners.add(fn);
}
