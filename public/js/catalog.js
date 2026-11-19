import { collection, doc, getDoc, getDocs } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

export async function loadStoredGameSet(db) {
    const snapshot = await getDoc(doc(db, "gameSets", "picnic-2026"));
    return snapshot.exists() ? snapshot.data() : null;
}

export async function loadStoredQuestions(db) {
    const snapshot = await getDocs(collection(db, "questions"));
    if (snapshot.empty) {
        return null;
    }
    return snapshot.docs.map((item) => item.data());
}

export async function loadStoredMissions(db) {
    const snapshot = await getDocs(collection(db, "missions"));
    if (snapshot.empty) {
        return null;
    }
    return snapshot.docs.map((item) => item.data());
}

export async function loadStoredAnswers(db) {
    const snapshot = await getDocs(collection(db, "answerKeys"));
    const answers = {};
    snapshot.forEach((item) => {
        answers[item.id] = item.data();
    });
    return answers;
}
