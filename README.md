# Agenda OHB Santa Lucia

Agenda do dia compartilhada pela equipe do ambulatório. A secretária fotografa a lista impressa, o app lê horário, nome e idade, e cada paciente ganha três marcações com horário: **chegou**, **liberado pela enfermagem** e **chamado para consulta**. Toda marcação aparece na hora para todos.

- Hospedagem: GitHub Pages (arquivos estáticos deste repositório).
- Tempo real e login: Firebase (Firestore + Authentication, plano gratuito).
- Leitura da foto: Tesseract.js, no próprio aparelho. Nenhuma imagem sai do celular.
- Dados guardados: só horário, nome, idade e os horários das marcações. A cada dia, "Publicar agenda" apaga a lista anterior.

## Configuração

1. Preencha `firebase-config.js` com o bloco `firebaseConfig` do seu projeto Firebase.
2. No console do Firebase, em Firestore > Regras, cole o conteúdo de `firestore.rules` e publique.
3. Em Authentication, ative E-mail/senha e crie o usuário da equipe.
