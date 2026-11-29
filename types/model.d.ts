export type TranslationLeaf = string | number | boolean | null | ReadonlyArray<unknown>;

export type TranslationObject = {
  [key: string]: TranslationLeaf | TranslationObject;
};

export interface LanguageEntry {
  lang: string;
  name: string;
  path: string;
  module?: string;
  system?: string;
}

export interface ModuleManifest {
  id: string;
  title: string;
  description: string;
  version: string;
  compatibility: {
    minimum: string;
    verified?: string;
    maximum?: string;
  };
  authors?: Array<{ name: string; [key: string]: unknown }>;
  languages: LanguageEntry[];
  esmodules?: unknown;
  scripts?: unknown;
  styles?: unknown;
  packs?: unknown;
  coreTranslation?: unknown;
  relationships?: unknown;
}

export interface InstalledModuleSnapshot {
  id: string;
  version: string;
  title: string;
  coreTranslation: boolean;
  enMap: Map<string, TranslationLeaf>;
  officialCnMap: Map<string, TranslationLeaf>;
  upstreamAltZhMap: Map<string, TranslationLeaf>;
  upstreamAltZhLangs: string[];
}

export type SyncMode =
  | "full"
  | "gap-fill"
  | "bridge-zh"
  | "bridge-zh-gap-fill"
  | "skipped-complete-cn"
  | "skipped-excluded"
  | "skipped-no-en"
  | "skipped-no-translations";

export interface PlaceholderDiff {
  key: string;
  missingInTarget: string[];
  extraInTarget: string[];
  unclosedInTarget: string[];
}

export interface ModuleSyncResult {
  id: string;
  version: string;
  mode: SyncMode;
  enCount: number;
  eligibleEnCount: number;
  officialCnCount: number;
  emittedCount: number;
  fromPatchCount: number;
  fromUpstreamAltZhCount: number;
  fromSourceCount: number;
  skippedOfficialCnCount: number;
  skippedTypeMismatchCount: number;
  unusedPatchKeys: string[];
  supersededPatchKeys: string[];
  entries: Map<string, TranslationLeaf>;
  serialized: TranslationObject | null;
  placeholderDiffs: PlaceholderDiff[];
}

export interface SyncPlanStats {
  totalSourceKeys: number;
  matchedInstalledEnKeys: number;
  droppedCoreOrSystemOrMetaKeys: number;
  unmatchedSourceKeys: number;
  emittedModuleCount: number;
  emittedTotalKeys: number;
  skippedCompleteCnCount: number;
}

export interface SyncPlan {
  modules: ModuleSyncResult[];
  emittedModules: ModuleSyncResult[];
  languages: LanguageEntry[];
  collisions: Array<{ key: string; modules: string[] }>;
  stats: SyncPlanStats;
}

export interface ValidationIssue {
  severity: "error" | "warning";
  code: string;
  file: string;
  key?: string;
  message: string;
}

export interface ValidationReport {
  ok: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  moduleCount: number;
  totalKeys: number;
}

export interface AuditReport {
  staleKeys: Array<{ moduleId: string; key: string }>;
  upstreamOverlapKeys: Array<{ moduleId: string; key: string }>;
  coreOrSystemOverlapKeys: Array<{ moduleId: string; key: string }>;
  placeholderWarnings: Array<{ moduleId: string; diff: PlaceholderDiff }>;
  supersededPatches: Array<{ moduleId: string; key: string }>;
  untranslatedModules: Array<{
    id: string;
    enCount: number;
    officialCnCount: number;
    coveredCount: number;
  }>;
}
