// 수업 프리셋: 모드·제한 시간·모둠을 한 번에 고르는 묶음. 고른 뒤에도 각 항목은 따로 바꿀 수 있다.
export const PRESETS = [
    { id: "review", name: "복습 퀴즈", mode: "speed", timeLimitSec: 20, teamMode: "none", teamCount: 4, streakBonus: false, hint: "속도 퀴즈 · 20초 · 개인전" },
    { id: "team-battle", name: "모둠 대항전", mode: "speed", timeLimitSec: 15, teamMode: "random", teamCount: 4, streakBonus: true, hint: "속도 퀴즈 · 15초 · 무작위 4모둠 · 연속 정답 보너스" },
    { id: "golden", name: "골든벨", mode: "goldenbell", timeLimitSec: 15, teamMode: "none", teamCount: 4, streakBonus: false, hint: "골든벨 · 15초 · 개인전" },
    { id: "icebreak", name: "가벼운 시작", mode: "balance", timeLimitSec: 20, teamMode: "none", teamCount: 4, streakBonus: false, hint: "밸런스 · 20초 · 개인전" }
];

const MODES = ["speed", "goldenbell", "roulette", "coop-tap", "balance", "estimate", "timer", "chosung", "assign"];
const TEAM_MODES = ["none", "seat", "random"];

export function findPreset(id) {
    return PRESETS.find((preset) => preset.id === id) || null;
}

// 화면에 적용할 값만 돌려준다. 값이 이상하면 null.
export function presetSettings(id) {
    const preset = findPreset(id);
    if (!preset || !MODES.includes(preset.mode) || !TEAM_MODES.includes(preset.teamMode)) {
        return null;
    }
    const time = Number(preset.timeLimitSec);
    const count = Number(preset.teamCount);
    if (!Number.isInteger(time) || time < 5 || time > 600 || !Number.isInteger(count) || count < 2 || count > 8) {
        return null;
    }
    return { mode: preset.mode, timeLimitSec: time, teamMode: preset.teamMode, teamCount: count, streakBonus: preset.streakBonus === true };
}
