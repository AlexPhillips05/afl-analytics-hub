/** Field or List, as last chosen in this browser. */
export const VIEW_KEY = "btp-classic-view";

/** Runs in <head> before anything is drawn. The page arrives drawn as a ground, so someone who chose the list would see
 * it change: globals.css keeps the ground unseen for them until the page has read the choice. */
export const VIEW_SCRIPT =
  `try{if(localStorage.getItem("${VIEW_KEY}")==="list")document.documentElement.dataset.classicView="list"}catch(e){}`;
