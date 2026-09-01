/**
 * Moteur de reconnaissance servi depuis la page elle-même.
 *
 * Deux obstacles se cumulent dans une page ouverte sans serveur :
 *
 *  — Tesseract construit l'adresse de ses ressources par concaténation
 *    (`${langPath}/eng.traineddata.gz`), ce qu'une adresse de blob ne supporte
 *    pas ;
 *  — un fichier ouvert en `file://` a une origine opaque, et un worker créé
 *    depuis un blob n'y a pas le droit d'en charger un autre.
 *
 * La seule voie qui tienne est donc de ne dépendre d'aucune adresse : le
 * worker embarque ses quatre fichiers en base64, les décompresse lui-même, et
 * détourne `fetch` et `importScripts` vers ces octets. Rien ne transite par le
 * réseau, y compris quand un serveur est disponible.
 */

import { EMBEDDED_OCR_ASSETS } from '@/demo/ocr-assets.generated'
import pakoInflateSource from 'pako/dist/pako_inflate.min.js?raw'

export interface OcrAssetPaths {
  workerPath: string
  corePath: string
  langPath: string
}

let installed: OcrAssetPaths | null = null

/** Existe-t-il un moteur embarqué dans cette page ? */
export const hasEmbeddedOcr = (): boolean => EMBEDDED_OCR_ASSETS.length > 0

/**
 * Prépare le moteur embarqué et renvoie les chemins à passer à Tesseract.
 * Ces chemins ne servent qu'à former des adresses que le worker intercepte :
 * leur valeur n'a aucune importance.
 */
export function installEmbeddedOcrAssets(): OcrAssetPaths {
  if (installed) return installed

  const raw: Record<string, { data: string; inflate: boolean }> = {}
  for (const asset of EMBEDDED_OCR_ASSETS) {
    raw[asset.name] = { data: asset.data, inflate: asset.gzipped }
  }

  const source = `
${pakoInflateSource}

/* Les quatre fichiers du moteur, compressés et encodés avec la page. */
var RAW = ${JSON.stringify(raw)};
var CACHE = {};

function bytesOf(name) {
  if (!CACHE[name]) {
    var binary = atob(RAW[name].data);
    var buffer = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) buffer[i] = binary.charCodeAt(i);
    // Le fichier de langue reste compressé : Tesseract le décompresse lui-même.
    CACHE[name] = RAW[name].inflate ? pako.ungzip(buffer) : buffer;
  }
  return CACHE[name];
}

function match(url) {
  var text = String(url && url.url ? url.url : url);
  var names = Object.keys(RAW);
  for (var i = 0; i < names.length; i++) {
    if (text.endsWith(names[i])) return names[i];
  }
  return null;
}

/* Toute demande vers une ressource connue est servie depuis la mémoire. */
var nativeFetch = self.fetch.bind(self);
self.fetch = function (input, init) {
  var name = match(input);
  if (!name) return nativeFetch(input, init);
  return Promise.resolve(new Response(bytesOf(name), { status: 200 }));
};

/* Le cœur WebAssembly est évalué sur place, jamais chargé par adresse. */
var nativeImport = self.importScripts.bind(self);
var decoder = new TextDecoder();
self.importScripts = function () {
  for (var i = 0; i < arguments.length; i++) {
    var name = match(arguments[i]);
    if (name) (0, eval)(decoder.decode(bytesOf(name)));
    else nativeImport(arguments[i]);
  }
};

/* Puis le worker de Tesseract lui-même. */
(0, eval)(decoder.decode(bytesOf('worker.min.js')));
`

  installed = {
    workerPath: URL.createObjectURL(new Blob([source], { type: 'text/javascript' })),
    corePath: 'atelier-verre-ocr',
    langPath: 'atelier-verre-ocr',
  }
  return installed
}
