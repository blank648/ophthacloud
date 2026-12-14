# Recepție după actualizarea contractelor

## Ajustări frontend

- În **Programări**, păstrează doar acțiunea **Programare nouă**. În **Pacienți**, păstrează doar **Pacient nou**.
- În formularul de programare, înlocuiește câmpul de căutare și lista separată cu un singur câmp **Pacient**. Folosește placeholderul „Selectează pacientul”, cu iconiță de căutare în stânga și chevron în dreapta (combobox), și afișează rezultatele sub câmp pe măsură ce recepționerul tastează. Placeholderul „Caută după nume, CNP sau telefon” rămâne doar pentru bara de căutare din pagină, ca cele două câmpuri să nu se repete vizual.
- Reutilizează căutarea cu debounce de 250 ms. Câmpul trebuie să afișeze pacientul ales și să permită schimbarea selecției. Verifică săgețile, Enter, Escape, selecția prin atingere și afișarea la 360 px cu text la 200%.

## După update-ul lui Adrian

1. Actualizează `main` și citește contractele și documentația adăugate înainte de a porni implementarea.
2. Leagă fluxul telefonic conform contractului. Recepția face prima programare înainte ca pacientul să aibă cont. La sosire, recepția asociază programarea cu fișa și activează contul în etapa stabilită cu Adrian.
3. Leagă înregistrarea acordului și stările de acces din interfața medicului. Confirmă cine înregistrează acordul, ce acces acoperă și ce se afișează când acordul lipsește sau pacientul refuză. API-ul aplică regula de acces.
4. Verifică scenariul complet, de la apelul telefonic până la accesarea datelor vizate în interfața medicului. Include și cazul în care acordul lipsește.
