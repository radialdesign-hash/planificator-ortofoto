/* Tot ce depinde de dronă stă aici. Pentru altă dronă: încă un profil în DRONE; selecția din interfață nu există încă.
   fov: unghiul pe diagonală la cadrul 4:3; px: lățimea pozei pe mod (MP); interval: pauza minimă între poze, s;
   intervale: valorile din DJI Fly pentru poze la interval (specificații DJI), cele utile aici. */
const Drona = (() => {
  // Treptele de timp de expunere din DJI, 1/x s.
  const timpi = [100, 120, 160, 200, 240, 320, 400, 500, 640, 800, 1000, 1250, 1600, 2000, 2500, 3200, 4000, 5000, 6400, 8000, 10000, 12800, 16000];
  const DRONE = {
    mini4pro: { nume: 'Mini 4 Pro', fov: 82.1, px: { 12: 4032, 48: 8064 },
      // Cameră (specificații DJI): focală echivalentă și diafragmă fixe, ISO minim. focalaReala: din forumuri (6,7–6,9 mm), nu de la DJI.
      camera: { focala: 24, focalaReala: 6.7, diafragma: 1.7, raport: '4:3', iso: 100 },
      interval: { 12: 2, 48: 5 }, intervale: [2, 3, 5, 7, 10], viteza: [0.5, 12], inaltime: [10, 120], minute: [5, 34],
      // Specificații DJI, baterie standard, până la 0%, fără vânt: 30 min pe loc, 34 min la 6 m/s, 18 km la 11,3 m/s (adică 26,5 min).
      autonomie: [[0, 30], [6, 34], [11.3, 26.5]],
      // Limitele zonelor, în minute de la decolare la aterizare: 70% din 30 min, 80% din 34 min, maximul din specificații.
      zone: [21, 27, 34], puncte: 200, wpml: { enum: 68, sub: 0 } }
  };
  const p = DRONE.mini4pro, diag = 2 * Math.tan(p.fov / 2 * Math.PI / 180);
  const lat = diag * .8, lung = diag * .6;   // cât vede camera la 1 m distanță, pe latura mare și pe cea mică
  // Peste viteza de test bateria ține mai puțin; zonele se scurtează în aceeași proporție.
  const factor = v => { const [, [v1, t1], [v2, t2]] = p.autonomie; return v <= v1 ? 1 : (t1 + (t2 - t1) * (v - v1) / (v2 - v1)) / t1; };
  return { ...p, timpi, lat, lung, factor, gsd: (h, mp) => lat * h / p.px[mp] * 100, h: (gsd, mp) => gsd * p.px[mp] / (lat * 100) };
})();
if (typeof module !== 'undefined') module.exports = Drona;
