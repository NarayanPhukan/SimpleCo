import { getApp, getApps, initializeApp } from 'firebase/app';
import { getStorage, ref, uploadBytes, getDownloadURL } from 'firebase/storage';

const firebaseConfig = {
  apiKey: import.meta.env?.VITE_FIREBASE_API_KEY || 'AIzaSyCsC5EdTvkLVRL3rhwVLf-GwPDqKZb07o8',
  authDomain: import.meta.env?.VITE_FIREBASE_AUTH_DOMAIN || 'babygurl-crochet-dev.firebaseapp.com',
  projectId: import.meta.env?.VITE_FIREBASE_PROJECT_ID || 'babygurl-crochet-dev',
  storageBucket: import.meta.env?.VITE_FIREBASE_STORAGE_BUCKET || 'babygurl-crochet-dev.firebasestorage.app',
  messagingSenderId: import.meta.env?.VITE_FIREBASE_MESSAGING_SENDER_ID || '847852219630',
  appId: import.meta.env?.VITE_FIREBASE_APP_ID || '1:847852219630:web:e0079a8760c37f6e1957ff'
};

function getFirebaseStorageInstance() {
  const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  return getStorage(app);
}

/**
 * Compresses/resizes an image file cleanly in browser memory so both Firebase Storage uploads
 * and inline fallback stay compact & fast.
 */
export function prepareCompressedImage(file, { maxSide = 1280, quality = 0.84, preservePng = false } = {}) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Selected file could not be decoded as an image'));
      img.onload = () => {
        const w = img.naturalWidth || img.width || 800;
        const h = img.naturalHeight || img.height || 800;
        const scale = Math.min(1, maxSide / Math.max(w, h));
        const targetW = Math.max(1, Math.round(w * scale));
        const targetH = Math.max(1, Math.round(h * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({
            blob: file,
            dataUrl: String(reader.result || ''),
            orientation: targetH >= targetW ? 'portrait' : 'landscape'
          });
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const isPng = preservePng && (file.type === 'image/png' || String(file.name || '').toLowerCase().endsWith('.png'));
        const mime = isPng ? 'image/png' : 'image/jpeg';
        const dataUrl = isPng ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', quality);
        canvas.toBlob(
          (blob) => {
            resolve({
              blob: blob || file,
              dataUrl,
              orientation: targetH >= targetW ? 'portrait' : 'landscape',
              mime
            });
          },
          mime,
          quality
        );
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Uploads an image to Firebase Storage (under `folder/timestamp-random.ext`) with a timeout,
 * automatically falling back to the compact compressed data URL if Firebase Storage rules or
 * bucket provisioning are unavailable.
 */
export async function uploadImageAsset(file, { folder = 'products', maxSide = 1280, quality = 0.84, preservePng = false } = {}) {
  const prepared = await prepareCompressedImage(file, { maxSide, quality, preservePng });
  const safeName = String(file.name || 'image').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 40);
  const ext = prepared.mime === 'image/png' ? 'png' : 'jpg';
  const objectPath = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeName}.${ext}`;

  try {
    const storage = getFirebaseStorageInstance();
    const storageRef = ref(storage, objectPath);
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('Storage upload timed out')), 4500)
    );
    await Promise.race([
      uploadBytes(storageRef, prepared.blob, { contentType: prepared.mime || 'image/jpeg' }),
      timeoutPromise
    ]);
    const url = await Promise.race([getDownloadURL(storageRef), timeoutPromise]);
    return {
      url,
      source: 'firebase-storage',
      orientation: prepared.orientation
    };
  } catch {
    return {
      url: prepared.dataUrl,
      source: 'compressed-inline',
      orientation: prepared.orientation
    };
  }
}
