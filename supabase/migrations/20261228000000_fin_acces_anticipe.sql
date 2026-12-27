-- La fin de l'accès anticipé : le jeu ne demande plus d'adresse électronique. Comme les mentions légales le
-- promettaient, les adresses reçues sont effacées, avec la table qui les gardait et les colonnes qui y renvoyaient.
-- À appliquer seulement après le déploiement de la fonction « communaute » qui n'écrit plus ces colonnes.
alter table public.retours drop column inscription;
alter table public.cles drop column inscription;
drop table public.inscriptions;
