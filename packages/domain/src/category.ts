export interface CategoryRecord {
  id: string;
  active: boolean;
  effectiveAt: Date;
  retiredAt: Date | null;
}

export function isCategoryPubliclyActive(category: CategoryRecord, at: Date): boolean {
  if (!category.active || category.effectiveAt.getTime() > at.getTime()) {
    return false;
  }

  return category.retiredAt === null || category.retiredAt.getTime() > at.getTime();
}
