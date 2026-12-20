/* chords.js — reconhecimento/transposição de acordes (embutido) */
/* Pro Palco — reconhecimento, transposição e renderização de cifras.
 * Sem dependências: funciona offline e entende a notação brasileira
 * (7M, 7+, 7/9, 6/9, 4, (b5), (4/9), °/º) além da internacional (maj7, sus4, add9, ø).
 * Uso no navegador: window.Cifra.  Uso em Node (testes): require('./chords.js'). */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Cifra = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------- notas ---------- */
  const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const FLAT  = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const MIXED = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B']; // tom de Dó / Lá menor
  const BASE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  // nomes de tom mais usados para cada semitom
  const KEY_MAJ = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  const KEY_MIN = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];
  // tons maiores que usam bemóis / sustenidos (o menor segue o relativo maior)
  const FLAT_MAJ = new Set([5, 10, 3, 8, 1]);        // F Bb Eb Ab Db
  const SHARP_MAJ = new Set([7, 2, 9, 4, 11, 6]);    // G D A E B F#

  const ACC = { '#': 1, '♯': 1, 'b': -1, '♭': -1 };
  function noteIndex(n) {
    if (!n) return -1;
    let i = BASE[n[0]];
    if (i === undefined) return -1;
    for (const c of n.slice(1)) i += ACC[c] || 0;
    return ((i % 12) + 12) % 12;
  }

  /* ---------- gramática do acorde ----------
   * RAIZ  QUALIDADE?  (EXTENSÃO | MODIFICADOR | (GRUPO) | /EXT-NUMÉRICA)*  (/BAIXO)?
   * Só termos musicais são aceitos, então palavras como "Do", "Ela", "Agora", "Bem" nunca passam. */
  const NUM = '(?:2|4|5|6|7|9|11|13)';
  const ALT = '[#b♯♭+\\-]?' + NUM;
  const ROOT = '[A-G](?:#|b|♯|♭)?';
  const QUAL = '(?:maj|Maj|min|mi|m(?!aj)|M|dim|aug|°|º|ø|\\+|-)?';
  const EXT = '(?:(?:maj|Maj|M)?' + NUM + '(?:M|\\+)?)';
  const MOD = '(?:sus' + '(?:2|4)?|add[#b]?' + NUM + '|no[35]|omit[35]|alt|dim|aug|[#b♯♭]' + NUM + '|M)';
  const PALT = ALT + '(?:M|[+\\-])?';
  const PAREN = '\\((?:maj7|7M|sus[24]?|add' + NUM + '|' + PALT + ')(?:[,/ ]?' + PALT + ')*\\)';
  const SLASHEXT = '/' + ALT + '[+\\-]?';
  const BASS = '/' + ROOT;
  const CHORD_RE = new RegExp(
    '^(' + ROOT + ')(' + QUAL + '(?:' + EXT + '|' + MOD + '|' + PAREN + '|' + SLASHEXT + '(?![A-G]))*)(?:/(' + ROOT + '))?$'
  );

  function parse(tok) {
    if (!tok || tok.length > 24) return null;
    const m = CHORD_RE.exec(tok);
    if (!m) return null;
    return { root: m[1], suffix: m[2] || '', bass: m[3] || '' };
  }
  const isChord = tok => !!parse(tok);
  // só símbolos de acorde e nenhuma letra minúscula fora do vocabulário musical
  function looseParse(tok) {
    if (!tok || tok.length > 24) return null;
    const m = /^([A-G](?:#|b|♯|♭)?)([0-9#b♯♭()+\-°ºø,.\/A-Za-z]*?)(?:\/([A-G](?:#|b|♯|♭)?))?$/.exec(tok);
    if (!m) return null;
    const rest = m[2].replace(/maj|min|mi|dim|aug|sus|add|omit|alt|no|m|b|M/g, '');
    if (/[a-zA-Z]/.test(rest.replace(/\/[A-G]/g, ''))) return null;
    if (!/[0-9°ºø+()]/.test(m[2]) && m[2].length > 3) return null;
    return { root: m[1], suffix: m[2], bass: m[3] || '' };
  }

  /* ---------- tom ---------- */
  // "Am", "Bb", "F#m", "Dm7", "C (capo 2)" -> {i, minor}
  function keyInfo(k) {
    const m = /^\s*([A-G](?:#|b|♯|♭)?)(m(?!aj)|min|-)?/.exec(k || '');
    if (!m) return null;
    return { i: noteIndex(m[1]), minor: !!m[2] };
  }
  // tabela de grafia para um tom (sustenidos, bemóis ou mista no Dó)
  function spellingFor(key) {
    if (!key) return MIXED;
    const maj = key.minor ? (key.i + 3) % 12 : key.i;
    if (FLAT_MAJ.has(maj)) return FLAT;
    if (SHARP_MAJ.has(maj)) return SHARP;
    return MIXED;
  }
  function transposeKey(k, n) {
    const key = keyInfo(k);
    if (!key || !n) return k;
    const j = (((key.i + n) % 12) + 12) % 12;
    const rest = (k || '').trim().replace(/^[A-G](?:#|b|♯|♭)?(?:m(?!aj)|min|-)?/, '');
    return (key.minor ? KEY_MIN[j] + 'm' : KEY_MAJ[j]) + rest;
  }
  function targetKey(k, n) {
    const key = keyInfo(k);
    return key ? { i: (((key.i + n) % 12) + 12) % 12, minor: key.minor } : null;
  }

  // campo "Tom" com vários tons (pot-pourri): "C / D", "Dm/Em", "G, D e Em"
  const KEYTOK = /([A-G](?:#|b|♯|♭)?(?:m(?!aj)|min)?)(?![A-Za-z0-9#♯♭])/g;
  function splitKeys(k) {
    k = String(k || '').trim();
    const rest = k.replace(KEYTOK, '').replace(/\be\b/gi, '');
    if (!k || /[^\s\/,;&+→>\-–—]/.test(rest)) { const one = keyInfo(k); return one ? [k] : []; }
    return (k.match(KEYTOK) || []);
  }
  // transpõe cada tom mantendo os separadores digitados
  function transposeKeys(k, n) {
    if (!n) return k;
    const ks = splitKeys(k);
    if (ks.length < 2) return transposeKey(k, n);
    return String(k).trim().replace(KEYTOK, m => transposeKey(m, n));
  }

  /* ---------- transposição ---------- */
  function transposeNote(note, n, table) {
    const i = noteIndex(note);
    if (i < 0) return note;
    return table[(((i + n) % 12) + 12) % 12];
  }
  // transpõe um acorde; o sufixo é preservado exatamente como foi escrito
  function transpose(chord, n, table) {
    const p = parse(chord) || looseParse(chord);
    if (!p || !n) return chord;
    table = table || MIXED;
    return transposeNote(p.root, n, table) + p.suffix + (p.bass ? '/' + transposeNote(p.bass, n, table) : '');
  }

  /* ---------- classificação de linhas ---------- */
  // tokens que podem aparecer numa linha de acordes sem serem acordes
  const NEUTRAL = /^(?:[|:\-–—~%*.,→>()\[\]]+|[(\[]?(?:x?\d+x?|vezes|bis|n\.?c\.?|riff|repete)[)\]]?|\/+)$/i;
  // palavras comuns de letra que também são acordes válidos
  const AMBIG = new Set(['A', 'E', 'Em']);

  // separa pontuação em volta do acorde: "(G", "D)", "|C", "Am7|", "(Bb7(9))"
  function splitWrap(tok) {
    if (isChord(tok) || looseParse(tok)) return { pre: '', core: tok, post: '' };
    const m = /^([(\[|:]*)(.*?)([)\]|:,]*)$/.exec(tok);
    let pre = m[1], core = m[2], post = m[3];
    // devolve ao acorde os ")" que fecham um "(" interno, como em Bb7(9)
    while (post && post[0] === ')' && (core.split('(').length > core.split(')').length)) {
      core += ')'; post = post.slice(1);
    }
    return core && (isChord(core) || looseParse(core)) ? { pre, core, post } : null;
  }

  // é uma sequência só de acordes (e marcações neutras)?
  function chordTokens(str) {
    const parts = str.split(/(\s+)/);
    const toks = parts.filter((p, i) => !(i % 2) && p);
    if (!toks.length) return null;
    let chords = 0, ambig = 0, strict = 0, unknown = 0;
    for (const t of toks) {
      const w = splitWrap(t);
      if (w) { chords++; if (AMBIG.has(w.core)) ambig++; else if (isChord(w.core)) strict++; }
      else if (!NEUTRAL.test(t)) {
        if (/^[(\[].*[)\]]$/.test(t)) { /* anotação entre parênteses: ignora */ }
        else if (t.length <= 10 && /^[A-ZÀ-Þ]/.test(t)) unknown++;
        else unknown += 9;
      }
    }
    if (unknown > 1 || (unknown && strict < 2)) return null;
    if (!chords) return null;
    if (!strict && ambig < chords) return null; // só acordes "duvidosos": trata como letra
    // "E A" com espaço simples é mais provável ser letra que acordes
    if (ambig === chords && chords > 1 && !/\S\s{2,}\S/.test(str.trim())) return null;
    return parts;
  }

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // renderiza os tokens mantendo as colunas: se o acorde cresce/encolhe,
  // o espaço seguinte compensa (e a sobra passa adiante se não couber)
  function renderChordParts(parts, n, table) {
    let debt = 0;
    return parts.map((p, i) => {
      if (i % 2) {
        const want = p.length - debt;
        const len = Math.max(1, want);
        debt = len - want;
        return ' '.repeat(len);
      }
      if (!p) return '';
      const w = splitWrap(p);
      if (!w) return esc(p);
      const q = n ? transpose(w.core, n, table) : w.core;
      debt += q.length - w.core.length;
      return esc(w.pre) + '<b>' + esc(q) + '</b>' + esc(w.post);
    }).join('');
  }

  // acordes embutidos na letra entre colchetes
  function chordPro(l, n, table, ly) {
    const re = /\[([^\]\s]{1,24})\]/g;
    let m, lyr = '', top = '', last = 0, found = 0;
    while ((m = re.exec(l))) {
      if (!(isChord(m[1]) || looseParse(m[1]))) return null;
      lyr += l.slice(last, m.index); last = re.lastIndex; found++;
      const q = n ? transpose(m[1], n, table) : m[1];
      const col = Math.max(lyr.length, top.length ? top.length + 1 : 0);
      top += ' '.repeat(col - top.length) + '\u0000' + q + '\u0001';
      top = top; // marcadores trocados por <b> no final
      if (col > lyr.length) lyr += ' '.repeat(col - lyr.length);
    }
    if (!found) return null;
    lyr += l.slice(last);
    const visible = top.replace(/[\u0000\u0001]/g, '');
    if (ly) return esc(lyr.replace(/\s+$/, ''));
    const chordsHtml = esc(top).replace(/\u0000/g, '<b>').replace(/\u0001/g, '</b>');
    return lyr.trim() ? chordsHtml + '\n' + esc(lyr) : chordsHtml;
  }

  // "[Eu te Seguro - Tom: D]" ou linha "Tom: D" marcam o tom da parte seguinte (pot-pourri)
  const TOMRE = /(\btom\s*:?\s*)([A-G](?:#|b|♯|♭)?(?:m(?!aj)|min)?)(?![A-Za-z0-9])/i;
  function norm(text) {
    return String(text).replace(/[\u200b-\u200d\u2060\ufeff\u00ad]/g, '').replace(/[\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]/g, ' ').replace(/\t/g, '    ');
  }
  // lista os tons das partes, na ordem ("G", "D", "Em"); repetidos seguidos são unidos
  function partKeys(text) {
    const out = [];
    for (const l of norm(text || '').split('\n')) {
      let k = null;
      const sec = /^\s*\[([^\]]+)\]/.exec(l);
      if (sec) { const m = TOMRE.exec(sec[1]); if (m) k = m[2]; }
      else { const m = /^\s*tom\s*:\s*([A-G](?:#|b|♯|♭)?(?:m(?!aj)|min)?)\s*$/i.exec(l); if (m) k = m[1]; }
      if (k && out[out.length - 1] !== k) out.push(k);
    }
    return out;
  }

  const SECTION = /^(\s*)(\[[^\]]+\])(.*)$/;
  const LABEL = /^(\s*)([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9 .ºª\-]{0,24}:)(\s.*)$/;

  /* text: cifra; n: semitons; key: tom original da música (string); ly: só letra */
  function render(text, n, key, ly) {
    if (!text || !text.trim()) return '<span class="mut">Nenhuma cifra cadastrada. Use “Editar” para adicionar.</span>';
    n = n || 0;
    text = norm(text);
    let k0 = key;
    if (!keyInfo(k0)) { // sem tom válido: usa o primeiro acorde da cifra
      for (const l of text.split('\n')) {
        const ps = chordTokens(l.replace(SECTION, '$1$3'));
        if (ps) { const w = ps.filter((p, i) => !(i % 2) && p).map(splitWrap).find(Boolean); if (w) { k0 = w.core; break; } }
      }
    }
    let table = spellingFor(targetKey(k0, n));
    const setPart = k => { table = spellingFor(targetKey(k, n)); };
    const out = text.replace(/\r/g, '').split('\n').map(l => {
      // [Seção] sozinha ou seguida de acordes: "[Intro] Am  F  C  G"
      const s = SECTION.exec(l);
      if (s && !isChord(s[2].slice(1, -1))) {
        const tm = TOMRE.exec(s[2]);
        if (tm) { setPart(tm[2]); if (n) s[2] = s[2].replace(TOMRE, (m, p1, k) => p1 + transposeKey(k, n)); }
        const rest = s[3];
        if (!rest.trim()) return s[1] + '<i>' + esc(s[2]) + '</i>';
        const ps = chordTokens(rest);
        if (ly) return ps ? '<i>' + esc(s[2]) + '</i>' : '<i>' + esc(s[2]) + '</i>' + esc(rest);
        return s[1] + '<i>' + esc(s[2]) + '</i>' + (ps ? renderChordParts(ps, n, table) : esc(rest));
      }
      const cp = chordPro(l, n, table, ly);
      if (cp !== null) return cp;
      const parts = chordTokens(l);
      if (parts) return ly ? null : renderChordParts(parts, n, table);
      // "Intro: C  G  Am" / "Tom: G"
      const lb = LABEL.exec(l);
      if (lb) {
        const tk = /^\s*tom\s*:\s*([A-G](?:#|b|♯|♭)?(?:m(?!aj)|min)?)\s*$/i.exec(l);
        if (tk) setPart(tk[1]);
        const ps = chordTokens(lb[3]);
        if (ps) return ly ? null : lb[1] + '<span class="lbl">' + esc(lb[2]) + '</span>' + renderChordParts(ps, n, table);
      }
      return esc(l);
    }).filter(x => x !== null).join('\n');
    return ly ? out.replace(/\n{3,}/g, '\n\n') : out;
  }

  return { splitKeys, transposeKeys, partKeys, norm, parse, isChord, transpose, transposeKey, keyInfo, spellingFor, targetKey, render, chordTokens, SHARP, FLAT, MIXED };
});

