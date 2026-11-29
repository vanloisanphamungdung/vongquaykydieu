import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import {
  AppSettings,
  BackupPayload,
  Classroom,
  DEFAULT_SETTINGS,
  Question,
  TurnRecord,
} from '../types';

interface EdTechWheelDB extends DBSchema {
  classes: {
    key: string;
    value: Classroom;
  };
  questions: {
    key: string;
    value: Question;
  };
  history: {
    key: string;
    value: TurnRecord;
  };
  settings: {
    key: string;
    value: AppSettings;
  };
}

const DB_NAME = 'vong_quay_kien_thuc_db';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<EdTechWheelDB>> | null = null;

function getDb(): Promise<IDBPDatabase<EdTechWheelDB>> {
  if (!dbPromise) {
    dbPromise = openDB<EdTechWheelDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('classes')) {
          db.createObjectStore('classes', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('questions')) {
          db.createObjectStore('questions', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('history')) {
          db.createObjectStore('history', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings');
        }
      },
    });
  }
  return dbPromise;
}

export async function loadAllData(): Promise<{
  classes: Classroom[];
  questions: Question[];
  history: TurnRecord[];
  settings: AppSettings;
}> {
  const db = await getDb();
  const [classes, questions, history, savedSettings] = await Promise.all([
    db.getAll('classes'),
    db.getAll('questions'),
    db.getAll('history'),
    db.get('settings', 'app_settings'),
  ]);

  classes.sort((a, b) => a.createdAt - b.createdAt);
  questions.sort((a, b) => a.createdAt - b.createdAt);
  history.sort((a, b) => b.timestamp - a.timestamp);

  return {
    classes,
    questions,
    history,
    settings: savedSettings
      ? {
          ...DEFAULT_SETTINGS,
          ...savedSettings,
          scoring: { ...DEFAULT_SETTINGS.scoring, ...(savedSettings.scoring ?? {}) },
        }
      : DEFAULT_SETTINGS,
  };
}

export async function saveClass(classroom: Classroom): Promise<void> {
  const db = await getDb();
  await db.put('classes', classroom);
}

export async function deleteClassById(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('classes', id);
}

export async function saveQuestion(question: Question): Promise<void> {
  const db = await getDb();
  await db.put('questions', question);
}

export async function saveQuestionsBatch(questions: Question[]): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('questions', 'readwrite');
  await Promise.all([...questions.map((q) => tx.store.put(q)), tx.done]);
}

export async function deleteQuestionById(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('questions', id);
}

export async function clearAllQuestions(): Promise<void> {
  const db = await getDb();
  await db.clear('questions');
}

export async function addHistoryRecord(record: TurnRecord): Promise<void> {
  const db = await getDb();
  await db.put('history', record);
}

export async function clearAllHistory(): Promise<void> {
  const db = await getDb();
  await db.clear('history');
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  const db = await getDb();
  await db.put('settings', settings, 'app_settings');
}

export async function exportFullBackup(): Promise<BackupPayload> {
  const data = await loadAllData();
  return {
    version: 1,
    exportedAt: Date.now(),
    classes: data.classes,
    questions: data.questions,
    history: data.history,
    settings: data.settings,
  };
}

export async function restoreFullBackup(payload: BackupPayload): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['classes', 'questions', 'history', 'settings'], 'readwrite');
  await Promise.all([
    tx.objectStore('classes').clear(),
    tx.objectStore('questions').clear(),
    tx.objectStore('history').clear(),
  ]);

  for (const c of payload.classes ?? []) {
    await tx.objectStore('classes').put(c);
  }
  for (const q of payload.questions ?? []) {
    await tx.objectStore('questions').put(q);
  }
  for (const h of payload.history ?? []) {
    await tx.objectStore('history').put(h);
  }
  if (payload.settings) {
    await tx.objectStore('settings').put(
      {
        ...DEFAULT_SETTINGS,
        ...payload.settings,
        scoring: { ...DEFAULT_SETTINGS.scoring, ...(payload.settings.scoring ?? {}) },
      },
      'app_settings',
    );
  }
  await tx.done;
}

export async function clearAllDatabase(): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['classes', 'questions', 'history', 'settings'], 'readwrite');
  await Promise.all([
    tx.objectStore('classes').clear(),
    tx.objectStore('questions').clear(),
    tx.objectStore('history').clear(),
    tx.objectStore('settings').clear(),
    tx.done,
  ]);
}
