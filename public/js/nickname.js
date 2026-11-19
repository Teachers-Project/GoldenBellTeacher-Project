const BLOCKED = ["시발", "씨발", "병신", "지랄", "개새끼", "씹년", "좆", "보지"];

function compact(value) {
    return String(value || "").normalize("NFKC").replace(/\s+/g, "").toLowerCase();
}

export function nicknameProblem(nickname) {
    const value = String(nickname || "").trim();
    if (!value || value.length > 16) {
        return "닉네임은 1자에서 16자까지입니다.";
    }
    if (BLOCKED.some((word) => compact(value).includes(word))) {
        return "다른 닉네임을 써 주세요.";
    }
    return "";
}

export function canPublishText(text) {
    const value = String(text || "").trim();
    return value.length > 0 && value.length <= 40 && !BLOCKED.some((word) => compact(value).includes(word));
}
