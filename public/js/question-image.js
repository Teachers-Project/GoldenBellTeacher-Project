// 문항 그림: 작게 줄인 이미지를 data URL 글자로 문제와 함께 저장한다(별도 저장소 없음).
// 파일·방 문서·화면 어디서든 같은 검사를 거친 값만 <img>에 넣는다.
export const MAX_IMAGE_CHARS = 150000;

const PATTERN = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

export function isValidImage(value) {
    return typeof value === "string" && value.length <= MAX_IMAGE_CHARS && PATTERN.test(value);
}

// 검사를 통과한 그림만 보여 주고, 아니면 숨긴다.
export function showImage(img, value) {
    if (img && isValidImage(value)) {
        img.src = value;
        img.hidden = false;
        return;
    }
    if (img) {
        img.removeAttribute("src");
        img.hidden = true;
    }
}

// 브라우저에서 고른 그림 파일을 줄여서 JPEG data URL로 돌려 준다.
export async function compressImage(file, maxChars = MAX_IMAGE_CHARS) {
    if (!file || !/^image\/(jpeg|png|webp)$/.test(file.type)) {
        throw new Error("JPG, PNG, WebP 그림만 넣을 수 있습니다.");
    }
    const bitmap = await createImageBitmap(file);
    let side = 900;
    for (let round = 0; round < 8; round += 1) {
        const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const context = canvas.getContext("2d");
        // JPEG는 투명을 못 쓰므로 흰 바탕을 먼저 깐다.
        context.fillStyle = "#fff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        for (const quality of [0.85, 0.7, 0.55]) {
            const url = canvas.toDataURL("image/jpeg", quality);
            if (isValidImage(url)) {
                bitmap.close?.();
                return url;
            }
        }
        side = Math.round(side * 0.75);
    }
    bitmap.close?.();
    throw new Error("그림이 너무 큽니다. 더 작은 그림을 골라 주세요.");
}
