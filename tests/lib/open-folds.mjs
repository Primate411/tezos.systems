/** Rooms keep second-order detail in folds. Open every fold so a check can read it. */
export async function openFolds(page, root = '.chamber-overlay.active, .modal-overlay.active, .my-baker-drawer') {
  await page.locator(root).first().waitFor({ state: 'visible' });
  return page.evaluate(root => {
    const folds = [...document.querySelectorAll(root)].flatMap(node => [...node.querySelectorAll('details:not([open])')]);
    folds.forEach(node => { node.open = true; });
    return folds.length;
  }, root);
}
