// 순위 계산. 점수가 같으면 공동 순위(1, 1, 3)로 표시하고, 같은 순위 안에서는 닉네임 가나다순이다.

export const TOP_COUNT = 5;

// rows: [{ id, nickname, points }] → 순위 번호가 붙은 목록(점수 높은 순)
export function rankPlayers(rows) {
    const sorted = rows
        .filter((row) => typeof row.nickname === "string" && row.nickname.length > 0)
        .map((row) => ({ id: row.id, nickname: row.nickname, points: Number(row.points) || 0 }))
        .sort((left, right) => right.points - left.points || left.nickname.localeCompare(right.nickname, "ko"));
    return sorted.map((row) => ({
        ...row,
        rank: 1 + sorted.filter((other) => other.points > row.points).length
    }));
}

// 방 문서에 올릴 순위 요약. 상위 limit위까지의 목록(공동 순위는 모두 포함)과 참가자별 순위.
// 학생 휴대폰은 다른 사람의 점수 문서를 읽을 수 없어서, 호스트가 이 요약을 방에 올려 준다.
export function summarizeRanking(rows, limit = TOP_COUNT) {
    const ranked = rankPlayers(rows);
    return {
        rankTop: ranked.filter((row) => row.rank <= limit).map(({ rank, nickname, points }) => ({ rank, nickname, points })),
        rankOf: Object.fromEntries(ranked.map((row) => [row.id, { rank: row.rank, points: row.points }])),
        rankTotal: ranked.length
    };
}
