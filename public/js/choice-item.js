// 보기 한 줄을 "번호 칸 + 글 칸"으로 채운다. 번호가 이미 글자 앞에 붙어 있으면 떼어 낸다.
export function fillChoice(element, choice, index) {
    const number = document.createElement("span");
    number.className = "num";
    number.textContent = String(index + 1);
    const text = document.createElement("span");
    text.textContent = String(choice || "").replace(/^\d+\s*[.)．]\s*/, "");
    element.replaceChildren(number, text);
}
