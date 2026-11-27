// 방 꾸미기: 허용된 색 테마와 짧은 제목만 받는다. 값은 항상 이 파일의 검사를 거쳐 화면에 쓴다.
export const THEMES = [
    { id: "sky", name: "하늘", sky: "#bfe3f5", hover: "#a9d7ee", ink: "#1d6a8c" },
    { id: "mint", name: "민트", sky: "#c6e9dc", hover: "#b0ddcc", ink: "#1f6b52" },
    { id: "lavender", name: "라벤더", sky: "#dcd6f0", hover: "#cbc3e8", ink: "#5a4a9a" },
    { id: "apricot", name: "살구", sky: "#f8dcc4", hover: "#f1cba9", ink: "#9a5420" },
    { id: "butter", name: "버터", sky: "#f3e9b8", hover: "#eadc9a", ink: "#6e5a0c" },
    { id: "slate", name: "회청", sky: "#d3dde6", hover: "#c0cdd9", ink: "#3f5a73" }
];

export const FONTS = [
    { id: "default", name: "기본", family: '"Pretendard GOV", "Pretendard", "Malgun Gothic", system-ui, sans-serif' },
    { id: "dodum", name: "고운돋움", family: '"Gowun Dodum", "Malgun Gothic", system-ui, sans-serif', css: "https://cdn.jsdelivr.net/npm/@fontsource/gowun-dodum@5.0.8/index.css" },
    { id: "serif", name: "명조", family: '"Noto Serif KR", "Batang", serif', css: "https://cdn.jsdelivr.net/npm/@fontsource/noto-serif-kr@5.0.12/index.css" },
    { id: "system", name: "시스템", family: '"Malgun Gothic", "Apple SD Gothic Neo", system-ui, sans-serif' }
];

// 로고: 작은 PNG/JPEG 그림 글자만 허용한다.
export const MAX_LOGO_CHARS = 60000;
const LOGO_PATTERN = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/;
export function isValidLogo(value) {
    return typeof value === "string" && value.length <= MAX_LOGO_CHARS && LOGO_PATTERN.test(value);
}

// 파일을 160px 이하로 줄여 PNG 글자로 돌려 준다.
export async function compressLogo(file) {
    if (!file || !/^image\/(png|jpeg|webp)$/.test(file.type)) {
        throw new Error("PNG, JPG, WebP 그림만 넣을 수 있습니다.");
    }
    const bitmap = await createImageBitmap(file);
    for (let side = 160; side >= 48; side -= 32) {
        const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const url = canvas.toDataURL("image/png");
        if (isValidLogo(url)) {
            return url;
        }
    }
    throw new Error("그림이 너무 복잡합니다. 더 단순한 그림을 써 주세요.");
}

export const MAX_TITLE = 40;
export const DEFAULT_THEME = { id: "sky", font: "default", title: "", logo: "" };

export function normalizeTheme(value) {
    const id = THEMES.some((theme) => theme.id === value?.id) ? value.id : "sky";
    const title = typeof value?.title === "string"
        ? value.title.replace(/\s+/g, " ").trim().slice(0, MAX_TITLE)
        : "";
    const font = FONTS.some((item) => item.id === value?.font) ? value.font : "default";
    const logo = isValidLogo(value?.logo) ? value.logo : "";
    return { id, font, title, logo };
}

function loadFont(font) {
    if (!font.css || document.querySelector(`link[data-font="${font.id}"]`)) {
        return;
    }
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = font.css;
    link.dataset.font = font.id;
    document.head.append(link);
}

// 색 변수를 바꾸고, 제목 칸이 있으면 글자(textContent)로만 채운다.
export function applyTheme(value, titleElement, logoElement) {
    const theme = normalizeTheme(value);
    const colors = THEMES.find((item) => item.id === theme.id);
    const style = document.documentElement.style;
    style.setProperty("--sky", colors.sky);
    style.setProperty("--sky-hover", colors.hover);
    style.setProperty("--sky-ink", colors.ink);
    const font = FONTS.find((item) => item.id === theme.font);
    loadFont(font);
    style.setProperty("--font", font.family);
    if (logoElement) {
        if (theme.logo) {
            logoElement.src = theme.logo;
            logoElement.hidden = false;
        } else {
            logoElement.removeAttribute("src");
            logoElement.hidden = true;
        }
    }
    if (titleElement) {
        titleElement.textContent = theme.title;
        titleElement.hidden = !theme.title;
    }
    return theme;
}

// 에디터 미리보기처럼 한 상자 안에만 색·글꼴을 적용할 때 쓴다.
export function applyThemeTo(box, value) {
    const theme = normalizeTheme(value);
    const colors = THEMES.find((item) => item.id === theme.id);
    const font = FONTS.find((item) => item.id === theme.font);
    loadFont(font);
    box.style.setProperty("--sky", colors.sky);
    box.style.setProperty("--sky-hover", colors.hover);
    box.style.setProperty("--sky-ink", colors.ink);
    box.style.setProperty("font-family", font.family);
    return theme;
}
