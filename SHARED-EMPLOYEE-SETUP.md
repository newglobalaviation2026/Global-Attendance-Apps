# Attendance V1.2.9 — employee password shared with Global Leave
Project: e-project-aviation only. Do NOT deploy Firestore or Storage rules from this repository (Leave uses the same database).
This is a staged release. Do not merge the branch or migrate identities until the functions have been deployed and tested. Existing Leave staff retain their email, UID, password and leave history. Older attendance usernames remain for unlinked users. Linked users log in using their Leave email.
 
## Deployment order
1. On the existing GA_Production computer, with the isolated Google Cloud ADC credentials for newglobalaviation@gmail.com, download this branch's functions/index.js and functions/link-employee.js. Keep a backup of current files.
2. Run from GA_Production: `firebase deploy --only functions:attendanceAccount,functions:attendanceEmployeeReset --project e-project-aviation --account newglobalaviation@gmail.com`. No Gmail App Password needed for these functions. Check results.
3. Publish the staged HTML to the release branch only after step 2 succeeds.
4. Select one ordinary staff member (not Head Dept/HRD/Admin/Super Admin). Confirm same person with HRD, including whether they hold a privileged account under any other email. Use their attendance document ID and exact Leave email. From GA_Production: 
   `node functions/link-employee.js ATTENDANCE_ID EMAIL`
   Dry run does not write data. If mapping is verified, rerun with `--apply`. Do not link a head with a separate email. No automatic bulk mapping.
5. Sign out and log in to both apps using the Leave email and password. Check own logs and Leave history, not other users’ private data. Trigger Forgot Password using a consenting test staff email; check inbox, reset, then test both apps. Verify admin and Head Dept accounts remain separate.
6. Only then repeat step 4 for other confirmed ordinary staff.
 
## Important
- The former attendance identity is disabled, not deleted. Attendance document ID stays unchanged. No Leave documents are written.
- Linked staff password changes in either application affect both. Linked account email/username edits and deletion through Attendance admin are blocked to avoid affecting Leave history.
- If promoted to Head Dept or terminated, an authorized Firebase administrator must remove only the attendance claims from the shared identity, revoke its tokens and remove its private mapping (and restore the legacy attendance identity if appropriate); do not delete the shared identity. Perform this before changing roles.
- Native Firebase reset is sent only for linked staff with matching membership. Unlinked staff should contact admin. The public response does not reveal whether an email is registered.
- This source has not been tested against the live Firebase project. Do not infer success from a generic reset confirmation. 
