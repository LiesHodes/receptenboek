# Verbeteringen ten opzichte van de oude app

## Fouten die zijn opgelost

| # | Wat ging er mis | Nu |
| --- | --- | --- |
| 1 | Bij ijs telde portie M alleen het recept zonder basis: Vanille kwam op 10 g in plaats van 1010 g. | De basis telt mee. |
| 2 | De receptenlijst stond in een cookie van ongeveer 4 kB en verdween bij een paar recepten zonder melding. | De lijst staat in de database en op je apparaat. |
| 3 | Elke fout sloot de hele app af, ook een onbekend adres of "12,5" met een komma. | Een fout geeft een melding bij het veld; komma's mogen. |
| 4 | Hoofdletters werden aangepast: "AH" werd "Ah". | Alleen de eerste letter wordt een hoofdletter. |
| 5 | IJs werd bij elke keer opslaan afgerond op hele grammen, waardoor recepten langzaam verschoven. | De ingevoerde waarde blijft bewaard; afronden gebeurt alleen op het scherm. |
| 6 | Een oude versie aanpassen maakte die ongemerkt de beste versie. | De keuze staat zoals hij was. |
| 7 | "Schalen op totaal" bij een nieuw ijsrecept toonde een ongeschaalde basis. De schaalfactor werd ook gedeeld tussen gebruikers. | Basis en recept schalen samen, per recept. |
| 8 | "Basis bijwerken" vanuit een recept wiste categorie, score en portie en schreef de notities van het recept over die van de basis. | Een basis bewerk je apart, met alle gegevens. |
| 9 | Een basis verwijderen of hernoemen liet recepten zonder basis achter. Een basis verdween uit beeld als een recept dezelfde naam had. | Recepten verwijzen naar de basis zelf, niet naar de naam. Een gebruikte basis kun je niet verwijderen. |
| 10 | Een recept op de lijst dat naar 0 was geschaald kon niet meer omhoog. | Onder 0 kan niet; de app legt uit waarom. |
| 11 | Categorieën wijzigen schreef het Excel-bestand per recept opnieuw. Bij een onderbreking kon het bestand beschadigen. | Alles wordt in één keer opgeslagen. |
| 12 | De geheime sleutel stond in de code, en een link kon naar een vreemde website doorsturen. | Er staat geen geheime sleutel in de app en er zijn geen doorstuurlinks. |
| 13 | Klein en groot lagen vast op 75% en 110%. | Instelbaar per boek en per recept. |
| 14 | Eenheden werden per boek apart bijgehouden. | Eén lijst voor al je boeken. |

## Let op bij het importeren
- **IJs** krijgt vaste porties van 750, 1000 en 1100 g. Die zijn afgeleid van de oude percentages; pas ze aan bij het receptenboek (drie puntjes > Bewerken).
- In je broodbestand staan recepten met de naam "Test". Die kun je na het importeren verwijderen.
- Stappen in een notitie ("1. ... 2. ...") worden een los stappenplan. Staat er precies één oventemperatuur in de notitie, dan vult de app die in bij Oven. Loop dit na het importeren even na.
