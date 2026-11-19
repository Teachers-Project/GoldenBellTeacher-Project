export const SPIN_MS = 2400;

// 결과는 방 문서의 미션이다. 화면은 그 문장에 맞춰 돌아가기만 한다.
export function rouletteView(missions, room, now) {
    const started = room?.startedAt?.toMillis?.() || 0;
    if (!started || !room?.mission) {
        return { kind: "wait", text: "룰렛을 준비하는 중..." };
    }
    const list = missions?.length ? missions : [{ id: room.missionId, mission: room.mission }];
    const index = Math.max(0, list.findIndex((item) => item.id === room.missionId));
    const elapsed = now - started;
    if (elapsed < SPIN_MS) {
        const stepMs = 100;
        const totalSteps = Math.floor(SPIN_MS / stepMs);
        const steps = Math.floor(elapsed / stepMs);
        const behind = totalSteps - steps;
        const show = list[(index - behind + list.length * 8) % list.length];
        return { kind: "spin", text: show.mission };
    }
    const seconds = Math.max(0, Math.ceil((started + SPIN_MS + Number(room.timeLimitSec || 0) * 1000 - now) / 1000));
    return {
        kind: seconds > 0 ? "mission" : "done",
        text: room.mission,
        seconds
    };
}
