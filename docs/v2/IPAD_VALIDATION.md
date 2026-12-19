# Validation sur un iPad réel

**État : rien n'a été testé sur un iPad physique.** Tant que ce protocole n'a pas été suivi, la robustesse au bruit sur iPad est une **hypothèse** appuyée par des mesures sur PC. Durée : environ 15 minutes.

## Ce qu'un PC ne peut pas dire

- la réponse du micro de l'iPad et sa distance à la guitare ;
- le traitement que Safari applique malgré la demande contraire (suppression de bruit, contrôle de gain) ;
- la vitesse de calcul sur la puce de l'iPad, et la chauffe ;
- ta guitare, ta pièce, ta voix.

## Préparation

1. Ouvre Cordelia depuis l'écran d'accueil, guitare accordée, iPad à 50 cm de la rosace.
2. Va dans **Progrès**, puis **Diagnostic et calibrage**.

## Les tests

| # | Action | Réussi si |
|---|---|---|
| 1 | Lis la ligne **Analyse** pendant 30 secondes | plus de 80 trames/s, moins de 3 ms par bloc |
| 2 | **Test complet avec voix**, une première fois | « Parole seule » sous 2 fausses notes par minute, « Guitare seule » au-dessus de 90 % |
| 3 | Le même test avec la télévision ou de la musique à la place de la voix | note le résultat ; aucun objectif, c'est le cas le plus difficile |
| 4 | Une leçon **Les six cordes** pendant que quelqu'un parle à un mètre | aucune case annoncée fausse à cause de la voix |
| 5 | Chante la mélodie en jouant **L'hymne à la joie** | note ce qui est ignoré : le chant n'a été testé qu'avec une voix de synthèse et un chœur |
| 6 | Verrouille l'iPad au milieu d'un exercice, rouvre | « Reprendre » apparaît, au bon endroit |
| 7 | Mode avion, ferme puis rouvre Cordelia | tout fonctionne |
| 8 | **Copier le rapport** | colle-le quelque part : il contient toutes les mesures, aucun son |

## Si un test échoue

| Symptôme | Réglage |
|---|---|
| La voix crée encore des notes | Progrès → Écoute du micro → **Stricte** |
| Tes notes sont souvent « pas pu être jugées » dans le calme | **Souple** |
| Notes graves moins bien reconnues | rapproche l'iPad de la rosace |

Le rapport copié suffit pour corriger les seuils sans aucun enregistrement.

## Après une mise à jour depuis la version 1

Vérifie que tes étoiles, ta série de jours et tes riffs sont là. Les compétences affichent « À confirmer » : c'est voulu, voir [KNOWLEDGE_MODEL.md](KNOWLEDGE_MODEL.md).
