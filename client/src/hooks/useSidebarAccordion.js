import { useState, useCallback } from 'react';

/**
 * Global collapsed-by-default recursive sidebar accordion state manager.
 * Every expandable parent module or nested submenu defaults to collapsed (`false`)
 * on a fresh application load unless explicitly toggled open by the user.
 */
export function useSidebarAccordion() {
  const [openMap, setOpenMap] = useState(() => ({}));

  const isOpen = useCallback((menuKey) => Boolean(openMap[menuKey]), [openMap]);

  const toggle = useCallback((menuKey) => {
    setOpenMap((prev) => ({
      ...prev,
      [menuKey]: !prev[menuKey],
    }));
  }, []);

  const expandMany = useCallback((menuKeys = []) => {
    setOpenMap((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const key of menuKeys) {
        if (key && !next[key]) {
          next[key] = true;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, []);

  const collapseAll = useCallback(() => {
    setOpenMap({});
  }, []);

  return { isOpen, toggle, expandMany, collapseAll };
}
