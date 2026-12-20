// Empacota os plugins nativos para as páginas do app (que não passam por bundler).
import { Capacitor } from '@capacitor/core';
import { CapacitorSQLite } from '@capacitor-community/sqlite';
import { Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
window.PPNative = { Capacitor, CapacitorSQLite, Filesystem, Share };
