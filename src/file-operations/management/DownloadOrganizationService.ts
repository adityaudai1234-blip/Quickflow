import { IBrowserStorageArea } from '../../core/browser/types';
import { QuickFlowDownload } from '../../services/downloads/DownloadTypes';
import { splitFilenameAndExtension } from './FilenameTemplateEngine';
import {
  DOWNLOAD_CATEGORIES_STORAGE_KEY,
  DOWNLOAD_ORG_META_STORAGE_KEY,
  DOWNLOAD_TAGS_STORAGE_KEY,
  DownloadCategoryDefinition,
  EnrichedDownloadRecord,
  QuickFlowFileMetadata,
} from './FileManagementTypes';

const DEFAULT_CATEGORIES: DownloadCategoryDefinition[] = [
  { id: 'cat_exports', name: 'Exports', description: 'Generated CSV, JSON, and TXT exports', createdAt: 1 },
  { id: 'cat_scraped', name: 'Scraped Data', description: 'Extracted structured webpage datasets', createdAt: 2 },
  { id: 'cat_documents', name: 'Documents', description: 'PDFs, reports, and text documents', createdAt: 3 },
  { id: 'cat_images', name: 'Images', description: 'Downloaded images and media assets', createdAt: 4 },
  { id: 'cat_archives', name: 'Archives', description: 'Compressed bundles and packages', createdAt: 5 },
];

export class DownloadOrganizationService {
  private loaded = false;
  private metadataByDownloadId = new Map<string, QuickFlowFileMetadata>();
  private categories = new Map<string, DownloadCategoryDefinition>();
  private tagsCatalog = new Set<string>();

  constructor(private readonly storage?: IBrowserStorageArea) {
    for (const cat of DEFAULT_CATEGORIES) {
      this.categories.set(cat.id, { ...cat });
    }
  }

  private async readStorage<T>(key: string): Promise<T | undefined> {
    if (this.storage) {
      try {
        const res = await this.storage.get<T>(key);
        return res[key];
      } catch {
        return undefined;
      }
    }
    if (typeof localStorage !== 'undefined') {
      try {
        const raw = localStorage.getItem(key);
        return raw ? (JSON.parse(raw) as T) : undefined;
      } catch {
        return undefined;
      }
    }
    return undefined;
  }

  private async writeStorage(items: Record<string, unknown>): Promise<void> {
    if (this.storage) {
      try {
        await this.storage.set(items);
        return;
      } catch {
        // Ignore storage write quota errors
      }
    }
    if (typeof localStorage !== 'undefined') {
      try {
        for (const [k, v] of Object.entries(items)) {
          localStorage.setItem(k, JSON.stringify(v));
        }
      } catch {
        // Ignore quota errors
      }
    }
  }

  async init(): Promise<void> {
    if (this.loaded) return;

    const savedCategories = await this.readStorage<DownloadCategoryDefinition[]>(
      DOWNLOAD_CATEGORIES_STORAGE_KEY
    );
    if (Array.isArray(savedCategories) && savedCategories.length > 0) {
      this.categories.clear();
      for (const cat of savedCategories) {
        if (cat && typeof cat.id === 'string' && typeof cat.name === 'string') {
          this.categories.set(cat.id, { ...cat });
        }
      }
    } else {
      await this.persistCategories();
    }

    const savedMeta = await this.readStorage<Record<string, QuickFlowFileMetadata>>(
      DOWNLOAD_ORG_META_STORAGE_KEY
    );
    if (savedMeta && typeof savedMeta === 'object') {
      for (const [id, entry] of Object.entries(savedMeta)) {
        if (entry && typeof entry === 'object') {
          this.metadataByDownloadId.set(id, {
            downloadId: id,
            categoryId: entry.categoryId,
            categoryName: entry.categoryName,
            tags: Array.isArray(entry.tags)
              ? entry.tags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
              : [],
            notes: typeof entry.notes === 'string' ? entry.notes : undefined,
            pinned: Boolean(entry.pinned),
            displayLabel: typeof entry.displayLabel === 'string' ? entry.displayLabel : undefined,
            updatedAt: typeof entry.updatedAt === 'number' ? entry.updatedAt : Date.now(),
          });
        }
      }
    }

    const savedTags = await this.readStorage<string[]>(DOWNLOAD_TAGS_STORAGE_KEY);
    if (Array.isArray(savedTags)) {
      for (const t of savedTags) {
        if (typeof t === 'string' && t.trim()) {
          this.tagsCatalog.add(t.trim());
        }
      }
    }

    for (const meta of this.metadataByDownloadId.values()) {
      for (const tag of meta.tags) {
        this.tagsCatalog.add(tag);
      }
    }

    this.loaded = true;
  }

  private async persistCategories(): Promise<void> {
    await this.writeStorage({
      [DOWNLOAD_CATEGORIES_STORAGE_KEY]: Array.from(this.categories.values()),
    });
  }

  private async persistMetadata(): Promise<void> {
    const obj: Record<string, QuickFlowFileMetadata> = {};
    for (const [id, meta] of this.metadataByDownloadId.entries()) {
      obj[id] = meta;
    }
    await this.writeStorage({ [DOWNLOAD_ORG_META_STORAGE_KEY]: obj });
  }

  private async persistTags(): Promise<void> {
    await this.writeStorage({
      [DOWNLOAD_TAGS_STORAGE_KEY]: Array.from(this.tagsCatalog.values()).sort(),
    });
  }

  async listCategories(): Promise<DownloadCategoryDefinition[]> {
    await this.init();
    return Array.from(this.categories.values()).sort((a, b) => a.createdAt - b.createdAt);
  }

  async createCategory(name: string, description?: string): Promise<DownloadCategoryDefinition> {
    await this.init();
    const clean = String(name || '').trim().slice(0, 64);
    if (!clean) {
      throw new Error('Category name cannot be empty.');
    }
    const existing = Array.from(this.categories.values()).find(
      (c) => c.name.toLowerCase() === clean.toLowerCase()
    );
    if (existing) {
      return { ...existing };
    }
    const created: DownloadCategoryDefinition = {
      id: `cat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: clean,
      description: description?.trim().slice(0, 200),
      createdAt: Date.now(),
    };
    this.categories.set(created.id, created);
    await this.persistCategories();
    return { ...created };
  }

  async deleteCategory(categoryIdOrName: string): Promise<boolean> {
    await this.init();
    const target = Array.from(this.categories.values()).find(
      (c) =>
        c.id === categoryIdOrName ||
        c.name.toLowerCase() === String(categoryIdOrName).trim().toLowerCase()
    );
    if (!target) return false;
    this.categories.delete(target.id);
    let metaChanged = false;
    for (const [id, meta] of this.metadataByDownloadId.entries()) {
      if (meta.categoryId === target.id || meta.categoryName === target.name) {
        this.metadataByDownloadId.set(id, {
          ...meta,
          categoryId: undefined,
          categoryName: undefined,
          updatedAt: Date.now(),
        });
        metaChanged = true;
      }
    }
    await this.persistCategories();
    if (metaChanged) await this.persistMetadata();
    return true;
  }

  async listTags(): Promise<string[]> {
    await this.init();
    return Array.from(this.tagsCatalog.values()).sort((a, b) => a.localeCompare(b));
  }

  async registerTags(tags: string[]): Promise<string[]> {
    await this.init();
    let changed = false;
    for (const raw of tags) {
      const clean = String(raw || '').trim().slice(0, 48);
      if (clean && !this.tagsCatalog.has(clean)) {
        this.tagsCatalog.add(clean);
        changed = true;
      }
    }
    if (changed) {
      await this.persistTags();
    }
    return this.listTags();
  }

  async getMetadata(downloadId: string): Promise<QuickFlowFileMetadata | undefined> {
    await this.init();
    const found = this.metadataByDownloadId.get(downloadId);
    return found ? { ...found, tags: [...found.tags] } : undefined;
  }

  async getAllMetadataMap(): Promise<Map<string, QuickFlowFileMetadata>> {
    await this.init();
    const clone = new Map<string, QuickFlowFileMetadata>();
    for (const [k, v] of this.metadataByDownloadId.entries()) {
      clone.set(k, { ...v, tags: [...v.tags] });
    }
    return clone;
  }

  async updateDownloadOrganization(
    downloadId: string,
    patch: {
      category?: string | null;
      addTags?: string[];
      removeTags?: string[];
      replaceTags?: string[];
      notes?: string;
      pinned?: boolean;
      displayLabel?: string;
    }
  ): Promise<QuickFlowFileMetadata> {
    await this.init();
    const existing = this.metadataByDownloadId.get(downloadId) ?? {
      downloadId,
      tags: [],
      updatedAt: Date.now(),
    };

    let nextCategoryId = existing.categoryId;
    let nextCategoryName = existing.categoryName;

    if (patch.category === null || patch.category === '') {
      nextCategoryId = undefined;
      nextCategoryName = undefined;
    } else if (typeof patch.category === 'string' && patch.category.trim()) {
      const cat = await this.createCategory(patch.category.trim());
      nextCategoryId = cat.id;
      nextCategoryName = cat.name;
    }

    let tagSet = new Set(
      Array.isArray(patch.replaceTags)
        ? patch.replaceTags.map((t) => String(t).trim()).filter(Boolean)
        : existing.tags
    );

    if (Array.isArray(patch.addTags)) {
      for (const t of patch.addTags) {
        const clean = String(t).trim().slice(0, 48);
        if (clean) {
          tagSet.add(clean);
          this.tagsCatalog.add(clean);
        }
      }
    }

    if (Array.isArray(patch.removeTags)) {
      const toRemove = new Set(patch.removeTags.map((t) => String(t).trim().toLowerCase()));
      tagSet = new Set(Array.from(tagSet).filter((t) => !toRemove.has(t.toLowerCase())));
    }

    for (const t of tagSet) {
      this.tagsCatalog.add(t);
    }

    const updated: QuickFlowFileMetadata = {
      downloadId,
      categoryId: nextCategoryId,
      categoryName: nextCategoryName,
      tags: Array.from(tagSet).slice(0, 30),
      notes: patch.notes !== undefined ? patch.notes.slice(0, 500) : existing.notes,
      pinned: typeof patch.pinned === 'boolean' ? patch.pinned : existing.pinned,
      displayLabel:
        patch.displayLabel !== undefined
          ? patch.displayLabel.trim().slice(0, 120)
          : existing.displayLabel,
      updatedAt: Date.now(),
    };

    this.metadataByDownloadId.set(downloadId, updated);
    await Promise.all([this.persistMetadata(), this.persistTags()]);
    return { ...updated, tags: [...updated.tags] };
  }

  async deleteMetadataForDownloads(downloadIds: string[]): Promise<void> {
    await this.init();
    let changed = false;
    for (const id of downloadIds) {
      if (this.metadataByDownloadId.delete(id)) {
        changed = true;
      }
    }
    if (changed) {
      await this.persistMetadata();
    }
  }

  async enrichDownloads(downloads: QuickFlowDownload[]): Promise<EnrichedDownloadRecord[]> {
    await this.init();
    return downloads.map((dl) => {
      const meta = this.metadataByDownloadId.get(dl.id);
      const { extension } = splitFilenameAndExtension(dl.filename);
      return {
        ...dl,
        extension,
        metadata: meta ? { ...meta, tags: [...meta.tags] } : undefined,
      };
    });
  }
}
