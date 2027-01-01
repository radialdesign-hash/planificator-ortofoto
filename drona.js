/* Tot ce depinde de dronă stă aici. Pentru altă dronă: încă un profil în DRONE; selecția din interfață nu există încă.
   fov: unghiul pe diagonală la cadrul 4:3; px: lățimea pozei pe mod (MP); interval: pauza minimă între poze, s. */
const Drona = (() => {
  const DRONE = {
    mini4pro: { nume: 'Mini 4 Pro', fov: 82.1, px: { 12: 4032, 48: 8064 }, interval: { 12: 2, 48: 5 }, viteza: [1, 12], inaltime: [10, 120], minute: [8, 25], puncte: 200, wpml: { enum: 68, sub: 0 } }
  };
  const p = DRONE.mini4pro, diag = 2 * Math.tan(p.fov / 2 * Math.PI / 180);
  const lat = diag * .8, lung = diag * .6;   // cât vede camera la 1 m distanță, pe latura mare și pe cea mică
  return { ...p, lat, lung, gsd: (h, mp) => lat * h / p.px[mp] * 100, h: (gsd, mp) => gsd * p.px[mp] / (lat * 100) };
})();
if (typeof module !== 'undefined') module.exports = Drona;
