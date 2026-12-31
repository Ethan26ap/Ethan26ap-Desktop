import type { CurrencyCode } from '../types/workbook';
import { buildAdminAndDataEntryFormsVBA } from './vbaDataForms';

export interface VBAMacroOptions {
  businessName: string;
  location: string;
  welcomeMessage: string;
  currency: CurrencyCode;
}

function toVBASafeAscii(text: string): string {
  return text
    .replace(/[\u2014\u2013]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2022/g, '*')
    .replace(/\u25B8|\u2192/g, '->')
    .replace(/[^\x09\x0A\x0D\x20-\x7E]/g, '');
}

function buildFormBuilderSub(opts: VBAMacroOptions): string {
  const safeName = toVBASafeAscii(opts.businessName).replace(/"/g, '""');
  const safeLocation = toVBASafeAscii(opts.location).replace(/"/g, '""');
  const safeWelcome = toVBASafeAscii(opts.welcomeMessage).replace(/"/g, '""');

  return `' =============================================================================
'  AUTO-DESIGN BRANDED LOGIN USERFORM (frmSignIn)
'  Run macro "BuildBrandedSignInForm" (Alt + F8) to create and style the entire
'  UserForm automatically with exact colors, fonts, layout, and working code.
'
'  One-time Excel requirement:
'    File -> Options -> Trust Center -> Trust Center Settings -> Macro Settings
'    -> check "Trust access to the VBA project object model"
' =============================================================================
Public Sub BuildBrandedSignInForm()
    Dim vbProj As Object
    Dim vbComp As Object
    Dim ufComp As Object
    Dim ctrl As Object
    Dim exists As Boolean
    Dim ans As VbMsgBoxResult
    Dim codeLines As String

    On Error GoTo TrustErr
    Set vbProj = ThisWorkbook.VBProject
    Dim testCount As Long
    testCount = vbProj.VBComponents.Count
    On Error GoTo BuildErr

    exists = False
    For Each vbComp In vbProj.VBComponents
        If StrComp(vbComp.Name, "frmSignIn", vbTextCompare) = 0 Then
            exists = True
            Exit For
        End If
    Next vbComp

    If exists Then
        ans = MsgBox("UserForm 'frmSignIn' already exists." & vbCrLf & _
                     "Replace it with the newly designed Branded Login UserForm?", _
                     vbYesNo + vbQuestion, "Rebuild frmSignIn")
        If ans <> vbYes Then Exit Sub
        vbProj.VBComponents.Remove vbProj.VBComponents("frmSignIn")
    End If

    ' 3 = vbext_ct_MSForm
    Set ufComp = vbProj.VBComponents.Add(3)
    ufComp.Name = "frmSignIn"

    With ufComp.Properties
        .Item("Caption") = "Sign In — Access Control"
        .Item("Width") = 316
        .Item("Height") = 456
        .Item("BackColor") = RGB(255, 255, 255)
        .Item("StartUpPosition") = 1
        .Item("ShowModal") = True
    End With

    ' --- Dark Green Header Banner (#14532D) ---
    Set ctrl = ufComp.Designer.Controls.Add("Forms.Label.1", "lblHeaderBg", True)
    With ctrl
        .Caption = ""
        .Left = 0
        .Top = 0
        .Width = 320
        .Height = 68
        .BackColor = RGB(20, 83, 45)
        .BackStyle = 1
        .BorderStyle = 0
        .SpecialEffect = 0
    End With

    ' --- Business Name (White, Bold, 15pt) ---
    Set ctrl = ufComp.Designer.Controls.Add("Forms.Label.1", "lblBusinessName", True)
    With ctrl
        .Caption = "${safeName}"
        .Left = 20
        .Top = 14
        .Width = 264
        .Height = 24
        .ForeColor = vbWhite
        .BackStyle = 0
        .WordWrap = False
        .Font.Name = "Calibri"
        .Font.Size = 15
        .Font.Bold = True
    End With

    ' --- Business Location (Mint Green #D1FAE5, 9.5pt) ---
    Set ctrl = ufComp.Designer.Controls.Add("Forms.Label.1", "lblLocation", True)
    With ctrl
        .Caption = "${safeLocation}"
        .Left = 20
        .Top = 40
        .Width = 264
        .Height = 16
        .ForeColor = RGB(209, 250, 229)
        .BackStyle = 0
        .Font.Name = "Calibri"
        .Font.Size = 9.5
        .Font.Bold = False
    End With

    ' --- Gold Accent Stripe (#D4A017) ---
    Set ctrl = ufComp.Designer.Controls.Add("Forms.Label.1", "lblGoldStripe", True)
    With ctrl
        .Caption = ""
        .Left = 0
        .Top = 68
        .Width = 320
        .Height = 5
        .BackColor = RGB(212, 160, 23)
        .BackStyle = 1
        .BorderStyle = 0
        .SpecialEffect = 0
    End With

    ' --- Time-based Greeting (#14532D, Bold, 16pt) ---
    Set ctrl = ufComp.Designer.Controls.Add("Forms.Label.1", "lblGreeting", True)
    With ctrl
        .Caption = "Good evening"
        .Left = 20
        .Top = 88
        .Width = 264
        .Height = 24
        .ForeColor = RGB(20, 83, 45)
        .BackStyle = 0
        .Font.Name = "Calibri"
        .Font.Size = 16
        .Font.Bold = True
    End With

    ' --- Welcome Message (Slate Gray #475569, 10pt) ---
    Set ctrl = ufComp.Designer.Controls.Add("Forms.Label.1", "lblWelcome", True)
    With ctrl
        .Caption = "${safeWelcome}"
        .Left = 20
        .Top = 116
        .Width = 264
        .Height = 36
        .ForeColor = RGB(71, 85, 105)
        .BackStyle = 0
        .WordWrap = True
        .Font.Name = "Calibri"
        .Font.Size = 10
        .Font.Bold = False
    End With

    ' --- Username Caption & Input ---
    Set ctrl = ufComp.Designer.Controls.Add("Forms.Label.1", "lblUserCaption", True)
    With ctrl
        .Caption = "Username"
        .Left = 20
        .Top = 160
        .Width = 264
        .Height = 16
        .ForeColor = RGB(15, 23, 42)
        .BackStyle = 0
        .Font.Name = "Calibri"
        .Font.Size = 9.5
        .Font.Bold = False
    End With

    Set ctrl = ufComp.Designer.Controls.Add("Forms.TextBox.1", "txtUsername", True)
    With ctrl
        .Left = 20
        .Top = 178
        .Width = 264
        .Height = 26
        .BackColor = vbWhite
        .ForeColor = RGB(15, 23, 42)
        .SpecialEffect = 0
        .BorderStyle = 1
        .BorderColor = RGB(148, 163, 184)
        .SelectionMargin = False
        .Font.Name = "Calibri"
        .Font.Size = 11
        .TabIndex = 0
    End With

    ' --- Password Caption & Masked Input ---
    Set ctrl = ufComp.Designer.Controls.Add("Forms.Label.1", "lblPassCaption", True)
    With ctrl
        .Caption = "Password"
        .Left = 20
        .Top = 214
        .Width = 264
        .Height = 16
        .ForeColor = RGB(15, 23, 42)
        .BackStyle = 0
        .Font.Name = "Calibri"
        .Font.Size = 9.5
        .Font.Bold = False
    End With

    Set ctrl = ufComp.Designer.Controls.Add("Forms.TextBox.1", "txtPassword", True)
    With ctrl
        .Left = 20
        .Top = 232
        .Width = 264
        .Height = 26
        .BackColor = vbWhite
        .ForeColor = RGB(15, 23, 42)
        .SpecialEffect = 0
        .BorderStyle = 1
        .BorderColor = RGB(148, 163, 184)
        .SelectionMargin = False
        .PasswordChar = "*"
        .Font.Name = "Calibri"
        .Font.Size = 11
        .TabIndex = 1
    End With

    ' --- Show Password Checkbox ---
    Set ctrl = ufComp.Designer.Controls.Add("Forms.CheckBox.1", "chkShowPassword", True)
    With ctrl
        .Caption = "Show password"
        .Left = 20
        .Top = 266
        .Width = 150
        .Height = 18
        .BackColor = vbWhite
        .ForeColor = RGB(15, 23, 42)
        .Font.Name = "Calibri"
        .Font.Size = 9.5
        .TabIndex = 2
    End With

    ' --- Inline Error Label (#B91C1C) ---
    Set ctrl = ufComp.Designer.Controls.Add("Forms.Label.1", "lblError", True)
    With ctrl
        .Caption = ""
        .Left = 20
        .Top = 290
        .Width = 264
        .Height = 16
        .ForeColor = RGB(185, 28, 28)
        .BackStyle = 0
        .WordWrap = True
        .Font.Name = "Calibri"
        .Font.Size = 9
        .Font.Bold = False
    End With

    ' --- Primary SIGN IN Button (#166534) ---
    Set ctrl = ufComp.Designer.Controls.Add("Forms.CommandButton.1", "btnSignIn", True)
    With ctrl
        .Caption = "SIGN IN"
        .Left = 20
        .Top = 314
        .Width = 126
        .Height = 30
        .BackColor = RGB(22, 101, 52)
        .ForeColor = vbWhite
        .Font.Name = "Calibri"
        .Font.Size = 10.5
        .Font.Bold = True
        .Default = True
        .TakeFocusOnClick = False
        .TabIndex = 3
    End With

    ' --- Cancel Button (#E2E8F0) ---
    Set ctrl = ufComp.Designer.Controls.Add("Forms.CommandButton.1", "btnCancel", True)
    With ctrl
        .Caption = "Cancel"
        .Left = 158
        .Top = 314
        .Width = 126
        .Height = 30
        .BackColor = RGB(226, 232, 240)
        .ForeColor = RGB(15, 23, 42)
        .Font.Name = "Calibri"
        .Font.Size = 10.5
        .Font.Bold = True
        .Cancel = True
        .TakeFocusOnClick = False
        .TabIndex = 4
    End With

    ' --- Secondary Access-Control Action Row ---
    Set ctrl = ufComp.Designer.Controls.Add("Forms.CommandButton.1", "btnChangePass", True)
    With ctrl
        .Caption = "Change Password"
        .Left = 20
        .Top = 350
        .Width = 88
        .Height = 24
        .BackColor = RGB(238, 245, 241)
        .ForeColor = RGB(20, 83, 45)
        .Font.Name = "Calibri"
        .Font.Size = 8.5
        .Font.Bold = True
        .TakeFocusOnClick = False
        .TabIndex = 5
    End With

    Set ctrl = ufComp.Designer.Controls.Add("Forms.CommandButton.1", "btnManageUsers", True)
    With ctrl
        .Caption = "Manage Users"
        .Left = 112
        .Top = 350
        .Width = 88
        .Height = 24
        .BackColor = RGB(254, 249, 195)
        .ForeColor = RGB(113, 63, 18)
        .Font.Name = "Calibri"
        .Font.Size = 8.5
        .Font.Bold = True
        .TakeFocusOnClick = False
        .TabIndex = 6
    End With

    Set ctrl = ufComp.Designer.Controls.Add("Forms.CommandButton.1", "btnExit", True)
    With ctrl
        .Caption = "Exit Workbook"
        .Left = 204
        .Top = 350
        .Width = 80
        .Height = 24
        .BackColor = RGB(254, 242, 242)
        .ForeColor = RGB(153, 27, 27)
        .Font.Name = "Calibri"
        .Font.Size = 8.5
        .Font.Bold = True
        .TakeFocusOnClick = False
        .TabIndex = 7
    End With

    ' --- Footer Bar Background (#E2E8F0) & Centered Text ---
    Set ctrl = ufComp.Designer.Controls.Add("Forms.Label.1", "lblFooterBg", True)
    With ctrl
        .Caption = ""
        .Left = 0
        .Top = 392
        .Width = 320
        .Height = 30
        .BackColor = RGB(226, 232, 240)
        .BackStyle = 1
        .BorderStyle = 0
        .SpecialEffect = 0
    End With

    Set ctrl = ufComp.Designer.Controls.Add("Forms.Label.1", "lblFooter", True)
    With ctrl
        .Caption = "Secure access | All sign-in activity is recorded"
        .Left = 12
        .Top = 400
        .Width = 280
        .Height = 16
        .ForeColor = RGB(71, 85, 105)
        .BackStyle = 0
        .TextAlign = 2
        .Font.Name = "Calibri"
        .Font.Size = 8.5
        .Font.Bold = False
    End With

    ' --- Self-contained event code injected into frmSignIn ---
    codeLines = ""
    codeLines = codeLines & "Option Explicit" & vbCrLf & vbCrLf
    codeLines = codeLines & "Private Const DEFAULT_FOOTER As String = ""Secure access | All sign-in activity is recorded""" & vbCrLf
    codeLines = codeLines & "Private mFailedAttempts As Integer" & vbCrLf & vbCrLf

    codeLines = codeLines & "Private Function ReadSetting(ByVal keyName As String, ByVal fallbackVal As String) As String" & vbCrLf
    codeLines = codeLines & "    Dim ws As Worksheet, r As Long" & vbCrLf
    codeLines = codeLines & "    On Error Resume Next" & vbCrLf
    codeLines = codeLines & "    Set ws = ThisWorkbook.Worksheets(""Settings"")" & vbCrLf
    codeLines = codeLines & "    On Error GoTo 0" & vbCrLf
    codeLines = codeLines & "    If ws Is Nothing Then ReadSetting = fallbackVal: Exit Function" & vbCrLf
    codeLines = codeLines & "    For r = 5 To 25" & vbCrLf
    codeLines = codeLines & "        If Trim$(CStr(ws.Cells(r, 1).Value)) = keyName Then" & vbCrLf
    codeLines = codeLines & "            If Trim$(CStr(ws.Cells(r, 2).Value)) <> """" Then" & vbCrLf
    codeLines = codeLines & "                ReadSetting = CStr(ws.Cells(r, 2).Value)" & vbCrLf
    codeLines = codeLines & "            Else" & vbCrLf
    codeLines = codeLines & "                ReadSetting = fallbackVal" & vbCrLf
    codeLines = codeLines & "            End If" & vbCrLf
    codeLines = codeLines & "            Exit Function" & vbCrLf
    codeLines = codeLines & "        End If" & vbCrLf
    codeLines = codeLines & "    Next r" & vbCrLf
    codeLines = codeLines & "    ReadSetting = fallbackVal" & vbCrLf
    codeLines = codeLines & "End Function" & vbCrLf & vbCrLf

    codeLines = codeLines & "Private Function TimeGreeting() As String" & vbCrLf
    codeLines = codeLines & "    Dim h As Integer" & vbCrLf
    codeLines = codeLines & "    h = Hour(Now)" & vbCrLf
    codeLines = codeLines & "    If h < 12 Then" & vbCrLf
    codeLines = codeLines & "        TimeGreeting = ""Good morning""" & vbCrLf
    codeLines = codeLines & "    ElseIf h < 17 Then" & vbCrLf
    codeLines = codeLines & "        TimeGreeting = ""Good afternoon""" & vbCrLf
    codeLines = codeLines & "    Else" & vbCrLf
    codeLines = codeLines & "        TimeGreeting = ""Good evening""" & vbCrLf
    codeLines = codeLines & "    End If" & vbCrLf
    codeLines = codeLines & "End Function" & vbCrLf & vbCrLf

    codeLines = codeLines & "Private Sub LogSignIn(ByVal u As String, ByVal act As String, ByVal outcome As String, ByVal note As String)" & vbCrLf
    codeLines = codeLines & "    Dim ws As Worksheet, nr As Long" & vbCrLf
    codeLines = codeLines & "    On Error Resume Next" & vbCrLf
    codeLines = codeLines & "    Set ws = ThisWorkbook.Worksheets(""AuditLog"")" & vbCrLf
    codeLines = codeLines & "    On Error GoTo 0" & vbCrLf
    codeLines = codeLines & "    If ws Is Nothing Then Exit Sub" & vbCrLf
    codeLines = codeLines & "    nr = ws.Cells(ws.Rows.Count, 1).End(xlUp).Row + 1" & vbCrLf
    codeLines = codeLines & "    If nr < 5 Then nr = 5" & vbCrLf
    codeLines = codeLines & "    ws.Cells(nr, 1).Value = Format$(Now, ""yyyy-mm-dd hh:nn:ss"")" & vbCrLf
    codeLines = codeLines & "    ws.Cells(nr, 2).Value = u" & vbCrLf
    codeLines = codeLines & "    ws.Cells(nr, 3).Value = act" & vbCrLf
    codeLines = codeLines & "    ws.Cells(nr, 4).Value = outcome" & vbCrLf
    codeLines = codeLines & "    ws.Cells(nr, 5).Value = note" & vbCrLf
    codeLines = codeLines & "End Sub" & vbCrLf & vbCrLf

    codeLines = codeLines & "Private Sub UnlockWorkbookSheets()" & vbCrLf
    codeLines = codeLines & "    Dim ws As Worksheet" & vbCrLf
    codeLines = codeLines & "    For Each ws In ThisWorkbook.Worksheets" & vbCrLf
    codeLines = codeLines & "        ws.Visible = xlSheetVisible" & vbCrLf
    codeLines = codeLines & "    Next ws" & vbCrLf
    codeLines = codeLines & "    On Error Resume Next" & vbCrLf
    codeLines = codeLines & "    ThisWorkbook.Worksheets(""Login"").Range(""B21"").Value = ""Signed in""" & vbCrLf
    codeLines = codeLines & "    ThisWorkbook.Worksheets(""Login"").Range(""B21"").Interior.Color = RGB(24, 76, 53)" & vbCrLf
    codeLines = codeLines & "    ThisWorkbook.Worksheets(""Dashboard"").Activate" & vbCrLf
    codeLines = codeLines & "    On Error GoTo 0" & vbCrLf
    codeLines = codeLines & "End Sub" & vbCrLf & vbCrLf

    codeLines = codeLines & "Private Sub UserForm_Initialize()" & vbCrLf
    codeLines = codeLines & "    Dim pad As Single, contentW As Single, btnW As Single, gap As Single" & vbCrLf
    codeLines = codeLines & "    pad = 20" & vbCrLf
    codeLines = codeLines & "    contentW = Me.InsideWidth - (pad * 2)" & vbCrLf
    codeLines = codeLines & "    gap = 12" & vbCrLf
    codeLines = codeLines & "    btnW = (contentW - gap) / 2" & vbCrLf
    codeLines = codeLines & "    lblHeaderBg.Width = Me.InsideWidth + 2" & vbCrLf
    codeLines = codeLines & "    lblGoldStripe.Width = Me.InsideWidth + 2" & vbCrLf
    codeLines = codeLines & "    lblBusinessName.Width = contentW" & vbCrLf
    codeLines = codeLines & "    lblLocation.Width = contentW" & vbCrLf
    codeLines = codeLines & "    lblGreeting.Width = contentW" & vbCrLf
    codeLines = codeLines & "    lblWelcome.Width = contentW" & vbCrLf
    codeLines = codeLines & "    txtUsername.Width = contentW" & vbCrLf
    codeLines = codeLines & "    txtPassword.Width = contentW" & vbCrLf
    codeLines = codeLines & "    lblError.Width = contentW" & vbCrLf
    codeLines = codeLines & "    btnSignIn.Left = pad: btnSignIn.Width = btnW" & vbCrLf
    codeLines = codeLines & "    btnCancel.Left = pad + btnW + gap: btnCancel.Width = btnW" & vbCrLf
    codeLines = codeLines & "    lblFooterBg.Width = Me.InsideWidth + 2" & vbCrLf
    codeLines = codeLines & "    lblFooterBg.Top = Me.InsideHeight - lblFooterBg.Height" & vbCrLf
    codeLines = codeLines & "    lblFooter.Left = 12: lblFooter.Width = Me.InsideWidth - 24" & vbCrLf
    codeLines = codeLines & "    lblFooter.Top = lblFooterBg.Top + 8" & vbCrLf
    codeLines = codeLines & "    lblBusinessName.Caption = ReadSetting(""Business Name"", ""${safeName}"")" & vbCrLf
    codeLines = codeLines & "    lblLocation.Caption = ReadSetting(""Location"", ""${safeLocation}"")" & vbCrLf
    codeLines = codeLines & "    lblGreeting.Caption = TimeGreeting()" & vbCrLf
    codeLines = codeLines & "    lblWelcome.Caption = ReadSetting(""Welcome Message"", ""${safeWelcome}"")" & vbCrLf
    codeLines = codeLines & "    lblFooter.Caption = DEFAULT_FOOTER" & vbCrLf
    codeLines = codeLines & "    lblError.Caption = """"" & vbCrLf
    codeLines = codeLines & "    txtPassword.PasswordChar = ""*""" & vbCrLf
    codeLines = codeLines & "    txtUsername.SetFocus" & vbCrLf
    codeLines = codeLines & "End Sub" & vbCrLf & vbCrLf

    codeLines = codeLines & "Private Sub chkShowPassword_Click()" & vbCrLf
    codeLines = codeLines & "    txtPassword.PasswordChar = IIf(chkShowPassword.Value, """", ""*"")" & vbCrLf
    codeLines = codeLines & "End Sub" & vbCrLf & vbCrLf

    codeLines = codeLines & "Private Sub txtUsername_Change()" & vbCrLf
    codeLines = codeLines & "    lblError.Caption = """"" & vbCrLf
    codeLines = codeLines & "End Sub" & vbCrLf & vbCrLf

    codeLines = codeLines & "Private Sub txtPassword_Change()" & vbCrLf
    codeLines = codeLines & "    lblError.Caption = """"" & vbCrLf
    codeLines = codeLines & "End Sub" & vbCrLf & vbCrLf

    codeLines = codeLines & "Private Sub btnSignIn_Click()" & vbCrLf
    codeLines = codeLines & "    Dim userRole As String, userStatus As String, u As String, p As String" & vbCrLf
    codeLines = codeLines & "    Dim res As String" & vbCrLf
    codeLines = codeLines & "    u = Trim$(txtUsername.Value): p = txtPassword.Value" & vbCrLf
    codeLines = codeLines & "    res = AuthenticateWorkbookUser(u, p, userRole, userStatus)" & vbCrLf
    codeLines = codeLines & "    If res = ""SETUP"" Then" & vbCrLf
    codeLines = codeLines & "        mFailedAttempts = 0" & vbCrLf
    codeLines = codeLines & "        gCurrentUser = IIf(u <> """", u, ""admin""): gCurrentRole = ""Admin""" & vbCrLf
    codeLines = codeLines & "        LogSignIn gCurrentUser, ""Sign In"", ""Setup Needed"", ""No password set yet""" & vbCrLf
    codeLines = codeLines & "        ApplyRolePermissions ""Admin""" & vbCrLf
    codeLines = codeLines & "        UpdateSessionStatus ""Signed in (Setup)"", RGB(24, 76, 53), gCurrentUser, ""Admin""" & vbCrLf
    codeLines = codeLines & "        On Error Resume Next: ThisWorkbook.Worksheets(""Users"").Activate: On Error GoTo 0" & vbCrLf
    codeLines = codeLines & "        MsgBox ""Welcome! No passwords are set yet. Use Admin User Manager on the Users sheet to set passwords for each profile."", vbInformation, lblBusinessName.Caption" & vbCrLf
    codeLines = codeLines & "        Unload Me: Exit Sub" & vbCrLf
    codeLines = codeLines & "    ElseIf res = ""OK"" Then" & vbCrLf
    codeLines = codeLines & "        mFailedAttempts = 0" & vbCrLf
    codeLines = codeLines & "        gCurrentUser = u: gCurrentRole = userRole" & vbCrLf
    codeLines = codeLines & "        LogSignIn u, ""Sign In"", ""Success"", ""Role: "" & userRole" & vbCrLf
    codeLines = codeLines & "        ApplyRolePermissions userRole" & vbCrLf
    codeLines = codeLines & "        UpdateSessionStatus ""Signed in"", RGB(24, 76, 53), u, userRole" & vbCrLf
    codeLines = codeLines & "        Unload Me" & vbCrLf
    codeLines = codeLines & "    ElseIf res = ""INACTIVE"" Then" & vbCrLf
    codeLines = codeLines & "        LogSignIn u, ""Sign In"", ""Blocked"", ""Deactivated profile""" & vbCrLf
    codeLines = codeLines & "        lblError.Caption = ""This user profile is deactivated. Contact the Administrator.""" & vbCrLf
    codeLines = codeLines & "        txtPassword.Value = """": txtPassword.SetFocus" & vbCrLf
    codeLines = codeLines & "    Else" & vbCrLf
    codeLines = codeLines & "        mFailedAttempts = mFailedAttempts + 1" & vbCrLf
    codeLines = codeLines & "        LogSignIn u, ""Sign In"", ""Failed ("" & mFailedAttempts & ""/3)"", ""Wrong credentials""" & vbCrLf
    codeLines = codeLines & "        If mFailedAttempts >= 3 Then" & vbCrLf
    codeLines = codeLines & "            MsgBox ""Three failed sign-in attempts. Workbook will close to protect your data."", vbCritical, ""Workbook Locked""" & vbCrLf
    codeLines = codeLines & "            Unload Me: ThisWorkbook.Close SaveChanges:=True" & vbCrLf
    codeLines = codeLines & "        Else" & vbCrLf
    codeLines = codeLines & "            lblError.Caption = ""Wrong username or password ("" & mFailedAttempts & ""/3).""" & vbCrLf
    codeLines = codeLines & "            txtPassword.Value = """": txtPassword.SetFocus" & vbCrLf
    codeLines = codeLines & "        End If" & vbCrLf
    codeLines = codeLines & "    End If" & vbCrLf
    codeLines = codeLines & "End Sub" & vbCrLf & vbCrLf

    codeLines = codeLines & "Private Sub btnChangePass_Click()" & vbCrLf
    codeLines = codeLines & "    Me.Hide: ChangeWorkbookPassword: Me.Show" & vbCrLf
    codeLines = codeLines & "End Sub" & vbCrLf & vbCrLf

    codeLines = codeLines & "Private Sub btnManageUsers_Click()" & vbCrLf
    codeLines = codeLines & "    Me.Hide: ManageUsersFromLogin: Me.Show" & vbCrLf
    codeLines = codeLines & "End Sub" & vbCrLf & vbCrLf

    codeLines = codeLines & "Private Sub btnExit_Click()" & vbCrLf
    codeLines = codeLines & "    Unload Me: ExitWorkbook" & vbCrLf
    codeLines = codeLines & "End Sub" & vbCrLf & vbCrLf

    codeLines = codeLines & "Private Sub btnCancel_Click()" & vbCrLf
    codeLines = codeLines & "    LogSignIn Trim$(txtUsername.Value), ""Sign In"", ""Cancelled"", ""User cancelled sign-in""" & vbCrLf
    codeLines = codeLines & "    Unload Me" & vbCrLf
    codeLines = codeLines & "End Sub" & vbCrLf

    ufComp.CodeModule.AddFromString codeLines

    MsgBox "Branded Login UserForm 'frmSignIn' has been designed and built successfully!" & vbCrLf & vbCrLf & _
           "Run 'ShowBrandedSignIn' (or click the Sign In button on the Login sheet) to preview it.", _
           vbInformation, "Form Built Successfully"
    Exit Sub

TrustErr:
    MsgBox "Excel blocked automatic UserForm creation because VBA Project access is turned off." & vbCrLf & vbCrLf & _
           "Enable it once on Windows Excel:" & vbCrLf & _
           "1. File -> Options -> Trust Center -> Trust Center Settings" & vbCrLf & _
           "2. Click Macro Settings" & vbCrLf & _
           "3. Check 'Trust access to the VBA project object model'" & vbCrLf & _
           "4. Click OK, then run BuildBrandedSignInForm again." & vbCrLf & vbCrLf & _
           "(Note: On Mac Excel, add the UserForm manually in Alt+F11 -> Insert -> UserForm.)", _
           vbExclamation, "One-Time Excel Setting Needed"
    Exit Sub

BuildErr:
    MsgBox "Unable to finish building frmSignIn: " & Err.Description, vbCritical, "Build Error"
End Sub

Public Sub ShowBrandedSignIn()
    ' Preview or launch the branded frmSignIn UserForm
    On Error GoTo NotBuilt
    Dim uf As Object
    Set uf = VBA.UserForms.Add("frmSignIn")
    uf.Show
    Exit Sub
NotBuilt:
    MsgBox "Run 'BuildBrandedSignInForm' first (Alt + F8) to generate the frmSignIn UserForm.", _
           vbInformation, "Sign-In Form Not Built Yet"
End Sub`;
}

export function getVBACodeBundle(opts: VBAMacroOptions): string {
  const safeName = toVBASafeAscii(opts.businessName).replace(/"/g, '""');
  const safeLocation = toVBASafeAscii(opts.location).replace(/"/g, '""');
  const safeWelcome = toVBASafeAscii(opts.welcomeMessage).replace(/"/g, '""');

  return toVBASafeAscii(`Attribute VB_Name = "modGrainRetailMacros"
Option Explicit

' =============================================================================
'  ${opts.businessName} — Macro-Enabled Workbook Module (.bas)
'  Location: ${opts.location}
'  Currency: ${opts.currency}
'
'  HOW TO CONVERT TO .XLSM:
'    1. Open your downloaded .xlsx workbook in Microsoft Excel.
'    2. Press Alt + F11 to open the Visual Basic Editor.
'    3. Click File -> Import File... and choose this .bas file.
'    4. (Optional) Add UserForms named frmSignIn & frmChangePassword using the
'       code shown on the "VBA Macros" sheet in the workbook.
'    5. Close VBA Editor and click File -> Save As ->
'       "Excel Macro-Enabled Workbook (*.xlsm)".
' =============================================================================

Public Const FOOTER_TEXT As String = "Secure access | All sign-in activity is recorded"
Public gCurrentUser As String
Public gCurrentRole As String
Private gFailedAttempts As Integer

Public Function GetTimeGreeting() As String
    Dim h As Integer
    h = Hour(Now)
    If h < 12 Then
        GetTimeGreeting = "Good morning"
    ElseIf h < 17 Then
        GetTimeGreeting = "Good afternoon"
    Else
        GetTimeGreeting = "Good evening"
    End If
End Function

Public Function GetSettingValue(ByVal settingKey As String, ByVal fallback As String) As String
    Dim ws As Worksheet
    Dim r As Long
    On Error Resume Next
    Set ws = ThisWorkbook.Worksheets("Settings")
    On Error GoTo 0
    If ws Is Nothing Then
        GetSettingValue = fallback
        Exit Function
    End If
    For r = 5 To 25
        If Trim$(CStr(ws.Cells(r, 1).Value)) = settingKey Then
            If Trim$(CStr(ws.Cells(r, 2).Value)) <> "" Then
                GetSettingValue = CStr(ws.Cells(r, 2).Value)
            Else
                GetSettingValue = fallback
            End If
            Exit Function
        End If
    Next r
    GetSettingValue = fallback
End Function

Public Sub RecordAuditEvent(ByVal username As String, ByVal actionName As String, ByVal outcome As String, Optional ByVal notes As String = "")
    Dim ws As Worksheet
    Dim nextRow As Long
    On Error Resume Next
    Set ws = ThisWorkbook.Worksheets("AuditLog")
    On Error GoTo 0
    If ws Is Nothing Then Exit Sub
    nextRow = ws.Cells(ws.Rows.Count, 1).End(xlUp).Row + 1
    If nextRow < 5 Then nextRow = 5
    ws.Cells(nextRow, 1).Value = Format$(Now, "yyyy-mm-dd hh:nn:ss")
    ws.Cells(nextRow, 2).Value = username
    ws.Cells(nextRow, 3).Value = actionName
    ws.Cells(nextRow, 4).Value = outcome
    ws.Cells(nextRow, 5).Value = notes
End Sub

Public Sub UpdateSessionStatus(ByVal statusText As String, ByVal bgColor As Long, _
                               Optional ByVal activeUser As String = "—", _
                               Optional ByVal activeRole As String = "—")
    Dim ws As Worksheet
    On Error Resume Next
    Set ws = ThisWorkbook.Worksheets("Login")
    On Error GoTo 0
    If ws Is Nothing Then Exit Sub
    ws.Range("B21").Value = statusText
    ws.Range("B21").Interior.Color = bgColor
    ws.Range("F21").Value = activeUser
    ws.Range("I21").Value = activeRole
End Sub

Public Function AuthenticateWorkbookUser(ByVal uname As String, ByVal pwd As String, _
                                         ByRef outRole As String, ByRef outStatus As String) As String
    Dim wsUsers As Worksheet, r As Long, lastR As Long, anyPassSet As Boolean
    Dim uRow As String, pRow As String, roleRow As String, stRow As String
    outRole = "": outStatus = ""
    On Error Resume Next
    Set wsUsers = ThisWorkbook.Worksheets("Users")
    On Error GoTo 0
    If Not wsUsers Is Nothing Then
        lastR = wsUsers.Cells(wsUsers.Rows.Count, 1).End(xlUp).Row
        For r = 5 To lastR
            If Trim$(CStr(wsUsers.Cells(r, 4).Value)) <> "" Then anyPassSet = True
            uRow = Trim$(CStr(wsUsers.Cells(r, 1).Value))
            If uRow <> "" And StrComp(uRow, Trim$(uname), vbTextCompare) = 0 Then
                pRow = CStr(wsUsers.Cells(r, 4).Value)
                roleRow = Trim$(CStr(wsUsers.Cells(r, 3).Value))
                stRow = Trim$(CStr(wsUsers.Cells(r, 5).Value))
                outRole = IIf(roleRow = "", "Viewer", roleRow)
                outStatus = stRow
                If LCase$(stRow) <> "active" And stRow <> "" Then
                    AuthenticateWorkbookUser = "INACTIVE"
                    Exit Function
                End If
                If pRow <> "" And pwd = pRow Then
                    wsUsers.Cells(r, 13).Value = Format$(Now, "yyyy-mm-dd hh:nn:ss")
                    AuthenticateWorkbookUser = "OK"
                    Exit Function
                End If
            End If
        Next r
        If Not anyPassSet Then
            ' Also check Settings fallback password
            If GetSettingValue("Admin Password (Change Me)", "") = "" Then
                AuthenticateWorkbookUser = "SETUP"
                Exit Function
            End If
        End If
    End If
    ' Fallback single-admin check on Settings sheet
    Dim expUser As String, expPass As String
    expUser = GetSettingValue("Admin Username", "admin")
    expPass = GetSettingValue("Admin Password (Change Me)", "")
    If expPass = "" And wsUsers Is Nothing Then
        AuthenticateWorkbookUser = "SETUP"
        Exit Function
    End If
    If StrComp(Trim$(uname), Trim$(expUser), vbTextCompare) = 0 And expPass <> "" And pwd = expPass Then
        outRole = "Admin": outStatus = "Active"
        AuthenticateWorkbookUser = "OK"
        Exit Function
    End If
    AuthenticateWorkbookUser = "FAIL"
End Function

Public Sub ApplyRolePermissions(ByVal roleName As String)
    Dim ws As Worksheet, rKey As String, canSee As Boolean
    rKey = LCase$(Trim$(roleName))
    For Each ws In ThisWorkbook.Worksheets
        canSee = False
        If ws.Name = "Login" Or ws.Name = "Dashboard" Then
            canSee = True
        ElseIf rKey = "admin" Then
            canSee = True
        ElseIf rKey = "manager" Then
            canSee = (ws.Name <> "Users" And ws.Name <> "Settings" And ws.Name <> "VBA Macros")
        ElseIf rKey = "cashier" Then
            canSee = (ws.Name = "Sales" Or ws.Name = "Inventory" Or ws.Name = "Customers" Or _
                      ws.Name = "POS & EFRIS" Or ws.Name = "Credit & Debtors")
        ElseIf rKey = "accountant" Then
            canSee = (ws.Name = "Sales" Or ws.Name = "Stock Purchases" Or ws.Name = "Expenses" Or _
                      ws.Name = "Customers" Or ws.Name = "Team & Payroll" Or ws.Name = "POS & EFRIS" Or _
                      ws.Name = "Accounts & Till" Or ws.Name = "Credit & Debtors" Or ws.Name = "AuditLog")
        Else
            ' Viewer: read-friendly overview sheets only
            canSee = (ws.Name = "Sales" Or ws.Name = "Inventory" Or ws.Name = "Customers" Or ws.Name = "POS & EFRIS")
        End If
        ws.Visible = IIf(canSee, xlSheetVisible, xlSheetVeryHidden)
    Next ws
    On Error Resume Next
    ThisWorkbook.Worksheets("Dashboard").Activate
    On Error GoTo 0
End Sub

Public Sub HideProtectedSheets()
    Dim ws As Worksheet
    For Each ws In ThisWorkbook.Worksheets
        If ws.Name <> "Login" Then
            ws.Visible = xlSheetVeryHidden
        Else
            ws.Visible = xlSheetVisible
        End If
    Next ws
    gCurrentUser = "": gCurrentRole = ""
    UpdateSessionStatus "Not signed in", RGB(181, 120, 12), "—", "—"
    ThisWorkbook.Worksheets("Login").Activate
End Sub

Public Sub UnlockAllSheets()
    Dim ws As Worksheet
    For Each ws In ThisWorkbook.Worksheets
        ws.Visible = xlSheetVisible
    Next ws
    UpdateSessionStatus "Signed in", RGB(24, 76, 53), IIf(gCurrentUser <> "", gCurrentUser, "admin"), IIf(gCurrentRole <> "", gCurrentRole, "Admin")
    ThisWorkbook.Worksheets("Dashboard").Activate
End Sub

Public Sub SignInFromSheet()
    ' Launches the branded frmSignIn UserForm if built; otherwise falls back to InputBox prompt
    On Error GoTo UsePrompt
    Dim uf As Object
    Set uf = VBA.UserForms.Add("frmSignIn")
    uf.Show
    Exit Sub
UsePrompt:
    PromptWorkbookSignIn
End Sub

Public Sub LockAndReturnToLogin()
    RecordAuditEvent IIf(gCurrentUser <> "", gCurrentUser, "user"), "Sign Out", "Success", "Sheets locked"
    HideProtectedSheets
End Sub

Public Sub ExitWorkbook()
    RecordAuditEvent IIf(gCurrentUser <> "", gCurrentUser, "user"), "Exit", "Closed", "Workbook closed from Login page"
    HideProtectedSheets
    ThisWorkbook.Close SaveChanges:=True
End Sub

Private Function VerifyAdminAccess() As Boolean
    If LCase$(Trim$(gCurrentRole)) = "admin" Then VerifyAdminAccess = True: Exit Function
    Dim u As String, p As String, rOut As String, sOut As String, res As String
    u = InputBox("Admin access required. Enter Admin username:", "Admin Verification")
    If Trim$(u) = "" Then Exit Function
    p = InputBox("Enter Admin password for " & u & ":", "Admin Verification")
    res = AuthenticateWorkbookUser(u, p, rOut, sOut)
    If res = "SETUP" Or (res = "OK" And LCase$(rOut) = "admin") Then
        gCurrentUser = u: gCurrentRole = "Admin"
        ApplyRolePermissions "Admin"
        UpdateSessionStatus "Signed in", RGB(24, 76, 53), u, "Admin"
        VerifyAdminAccess = True
    Else
        RecordAuditEvent u, "Admin Verification", "Denied", "Not an active Admin"
        MsgBox "Admin privileges are required to add users, reset passwords, or deactivate/remove profiles.", vbCritical, "Access Denied"
    End If
End Function

Public Sub ManageUsersFromLogin()
    If Not VerifyAdminAccess() Then Exit Sub
    On Error GoTo UseMenu
    Dim uf As Object
    Set uf = VBA.UserForms.Add("frmUserManager")
    uf.Show
    Exit Sub
UseMenu:
    Dim choice As String
    choice = InputBox("Admin User Menu (run BuildAdminUserForm for the visual form):" & vbCrLf & _
                      "1 = Add User" & vbCrLf & _
                      "2 = Reset User Password" & vbCrLf & _
                      "3 = Activate / Deactivate User" & vbCrLf & _
                      "4 = Remove User Profile", "Admin User Manager", "1")
    Select Case Trim$(choice)
        Case "1": AdminAddUser
        Case "2": AdminResetUserPassword
        Case "3": AdminToggleUserStatus
        Case "4": AdminDeleteUser
    End Select
End Sub

Public Sub AdminAddUser()
    If Not VerifyAdminAccess() Then Exit Sub
    Dim ws As Worksheet, r As Long, u As String, fn As String, rl As String, pw As String
    Set ws = ThisWorkbook.Worksheets("Users")
    u = Trim$(InputBox("New Username:", "Admin Add User")): If u = "" Then Exit Sub
    fn = Trim$(InputBox("Full Name:", "Admin Add User")): If fn = "" Then Exit Sub
    rl = Trim$(InputBox("Role (Admin / Manager / Cashier / Accountant / Viewer):", "Admin Add User", "Cashier"))
    pw = InputBox("Temporary Password (min 6 chars):", "Admin Add User")
    If Len(pw) < 6 Then MsgBox "Password must be at least 6 characters.", vbExclamation: Exit Sub
    r = FindNextDataRow(ws, 1, 5)
    ws.Cells(r, 1).Value = u: ws.Cells(r, 2).Value = fn: ws.Cells(r, 3).Value = rl
    ws.Cells(r, 4).Value = pw: ws.Cells(r, 5).Value = "Active"
    ws.Cells(r, 6).Formula = "=IF($C" & r & "="""","""",""Yes"")"
    ws.Cells(r, 7).Formula = "=IF($C" & r & "="""","""",IF(OR($C" & r & "=""Admin"",$C" & r & "=""Manager"",$C" & r & "=""Cashier""),""Yes"",""View""))"
    ws.Cells(r, 8).Formula = "=IF($C" & r & "="""","""",IF(OR($C" & r & "=""Admin"",$C" & r & "=""Manager""),""Yes"",IF($C" & r & "=""Accountant"",""View"",""No"")))"
    ws.Cells(r, 9).Formula = "=IF($C" & r & "="""","""",IF(OR($C" & r & "=""Admin"",$C" & r & "=""Manager"",$C" & r & "=""Accountant""),""Yes"",""No""))"
    ws.Cells(r, 10).Formula = "=IF($C" & r & "="""","""",IF(OR($C" & r & "=""Admin"",$C" & r & "=""Manager"",$C" & r & "=""Cashier"",$C" & r & "=""Accountant""),""Yes"",""View""))"
    ws.Cells(r, 11).Formula = "=IF($C" & r & "="""","""",IF(OR($C" & r & "=""Admin"",$C" & r & "=""Manager"",$C" & r & "=""Accountant""),""Yes"",""No""))"
    ws.Cells(r, 12).Formula = "=IF($C" & r & "="""","""",IF($C" & r & "=""Admin"",""Yes"",""No""))"
    RecordAuditEvent gCurrentUser, "Admin Add User", "Success", u & " (" & rl & ")"
    MsgBox "Added user '" & u & "' (" & rl & ").", vbInformation, "Admin Add User"
End Sub

Public Sub AdminResetUserPassword()
    If Not VerifyAdminAccess() Then Exit Sub
    Dim ws As Worksheet, r As Long, lastR As Long, u As String, pw As String
    Set ws = ThisWorkbook.Worksheets("Users")
    u = Trim$(InputBox("Username to reset password:", "Admin Reset Password")): If u = "" Then Exit Sub
    lastR = ws.Cells(ws.Rows.Count, 1).End(xlUp).Row
    For r = 5 To lastR
        If StrComp(Trim$(CStr(ws.Cells(r, 1).Value)), u, vbTextCompare) = 0 Then
            pw = InputBox("New password for '" & u & "' (min 6 chars):", "Admin Reset Password")
            If Len(pw) < 6 Then MsgBox "Password must be at least 6 characters.", vbExclamation: Exit Sub
            ws.Cells(r, 4).Value = pw
            RecordAuditEvent gCurrentUser, "Admin Reset Password", "Success", u
            MsgBox "Password reset for '" & u & "'.", vbInformation, "Admin Reset Password"
            Exit Sub
        End If
    Next r
    MsgBox "User '" & u & "' not found.", vbExclamation
End Sub

Public Sub AdminToggleUserStatus()
    If Not VerifyAdminAccess() Then Exit Sub
    Dim ws As Worksheet, r As Long, lastR As Long, u As String, nextSt As String
    Set ws = ThisWorkbook.Worksheets("Users")
    u = Trim$(InputBox("Username to activate / deactivate:", "Admin User Status")): If u = "" Then Exit Sub
    lastR = ws.Cells(ws.Rows.Count, 1).End(xlUp).Row
    For r = 5 To lastR
        If StrComp(Trim$(CStr(ws.Cells(r, 1).Value)), u, vbTextCompare) = 0 Then
            nextSt = IIf(LCase$(CStr(ws.Cells(r, 5).Value)) = "active", "Inactive", "Active")
            ws.Cells(r, 5).Value = nextSt
            RecordAuditEvent gCurrentUser, "Admin Status Change", "Success", u & " -> " & nextSt
            MsgBox "User '" & u & "' is now " & nextSt & ".", vbInformation, "Admin User Status"
            Exit Sub
        End If
    Next r
    MsgBox "User '" & u & "' not found.", vbExclamation
End Sub

Public Sub AdminDeleteUser()
    If Not VerifyAdminAccess() Then Exit Sub
    Dim ws As Worksheet, r As Long, lastR As Long, u As String
    Set ws = ThisWorkbook.Worksheets("Users")
    u = Trim$(InputBox("Username to permanently remove:", "Admin Remove User")): If u = "" Then Exit Sub
    lastR = ws.Cells(ws.Rows.Count, 1).End(xlUp).Row
    For r = 5 To lastR
        If StrComp(Trim$(CStr(ws.Cells(r, 1).Value)), u, vbTextCompare) = 0 Then
            If MsgBox("Remove profile '" & u & "' permanently?", vbYesNo + vbExclamation, "Confirm Remove") <> vbYes Then Exit Sub
            ws.Rows(r).Delete
            RecordAuditEvent gCurrentUser, "Admin Remove User", "Success", u
            MsgBox "Removed user '" & u & "'.", vbInformation, "Admin Remove User"
            Exit Sub
        End If
    Next r
    MsgBox "User '" & u & "' not found.", vbExclamation
End Sub

Public Sub PromptWorkbookSignIn()
    Dim bizName As String
    Dim bizLoc As String
    Dim welcomeMsg As String
    Dim expectedUser As String
    Dim expectedPass As String
    Dim userInput As String
    Dim passInput As String

    bizName = GetSettingValue("Business Name", "${safeName}")
    bizLoc = GetSettingValue("Location", "${safeLocation}")
    welcomeMsg = GetSettingValue("Welcome Message", "${safeWelcome}")
    expectedUser = GetSettingValue("Admin Username", "admin")
    expectedPass = GetSettingValue("Admin Password (Change Me)", "")

    If expectedPass = "" Then
        gFailedAttempts = 0
        UnlockAllSheets
        RecordAuditEvent expectedUser, "Sign In", "Setup Needed", "Set password in Settings sheet"
        MsgBox GetTimeGreeting() & vbCrLf & vbCrLf & _
               bizName & " (" & bizLoc & ")" & vbCrLf & vbCrLf & _
               "No workbook password is set yet. Please enter an Admin Username and Password on the Settings sheet." & _
               vbCrLf & vbCrLf & FOOTER_TEXT, vbInformation, bizName & " — Initial Setup"
        ThisWorkbook.Worksheets("Settings").Activate
        Exit Sub
    End If

    userInput = InputBox(GetTimeGreeting() & "!" & vbCrLf & welcomeMsg & vbCrLf & vbCrLf & _
                         bizName & " | " & bizLoc & vbCrLf & vbCrLf & _
                         "Enter Username:" & vbCrLf & FOOTER_TEXT, bizName & " — SIGN IN")
    If Trim$(userInput) = "" Then
        RecordAuditEvent "(cancelled)", "Sign In", "Cancelled", "User closed username prompt"
        Exit Sub
    End If

    passInput = InputBox("Enter Password for " & userInput & ":" & vbCrLf & vbCrLf & FOOTER_TEXT, _
                         bizName & " — SIGN IN")
    If LCase$(Trim$(userInput)) = LCase$(Trim$(expectedUser)) And passInput = expectedPass Then
        gFailedAttempts = 0
        UnlockAllSheets
        RecordAuditEvent userInput, "Sign In", "Success", "Sheets unlocked"
        MsgBox GetTimeGreeting() & ", " & userInput & "! Access granted to " & bizName & ".", vbInformation, "Signed In"
    Else
        gFailedAttempts = gFailedAttempts + 1
        RecordAuditEvent userInput, "Sign In", "Failed (" & gFailedAttempts & "/3)", "Wrong username or password"
        If gFailedAttempts >= 3 Then
            MsgBox "Three failed sign-in attempts. The workbook will now close to protect your data." & vbCrLf & vbCrLf & FOOTER_TEXT, _
                   vbCritical, "Workbook Locked"
            ExitWorkbook
        Else
            HideProtectedSheets
            MsgBox "Wrong username or password. Attempt " & gFailedAttempts & " of 3." & vbCrLf & vbCrLf & FOOTER_TEXT, _
                   vbCritical, "Access Denied"
        End If
    End If
End Sub

Public Sub ChangeWorkbookPassword()
    Dim bizName As String, targetUser As String, enteredCurrent As String
    Dim newPass As String, confirmPass As String
    Dim wsUsers As Worksheet, wsSet As Worksheet, r As Long, lastR As Long, found As Long

    bizName = GetSettingValue("Business Name", "${safeName}")
    targetUser = Trim$(InputBox("Enter Username to change password:", bizName & " — Change Password", gCurrentUser))
    If targetUser = "" Then Exit Sub

    enteredCurrent = InputBox("Enter current password for '" & targetUser & "':" & vbCrLf & vbCrLf & FOOTER_TEXT, bizName & " — Change Password")

    On Error Resume Next
    Set wsUsers = ThisWorkbook.Worksheets("Users")
    On Error GoTo 0
    If Not wsUsers Is Nothing Then
        lastR = wsUsers.Cells(wsUsers.Rows.Count, 1).End(xlUp).Row
        For r = 5 To lastR
            If StrComp(Trim$(CStr(wsUsers.Cells(r, 1).Value)), targetUser, vbTextCompare) = 0 Then
                found = r: Exit For
            End If
        Next r
    End If

    If found > 0 Then
        Dim curStored As String: curStored = CStr(wsUsers.Cells(found, 4).Value)
        If curStored <> "" And enteredCurrent <> curStored Then
            RecordAuditEvent targetUser, "Change Password", "Failed", "Wrong current password"
            MsgBox "Incorrect current password.", vbCritical, bizName & " — Change Password"
            Exit Sub
        End If
    Else
        Dim admStored As String: admStored = GetSettingValue("Admin Password (Change Me)", "")
        If admStored <> "" And enteredCurrent <> admStored Then
            RecordAuditEvent targetUser, "Change Password", "Failed", "Wrong current password"
            MsgBox "Incorrect current password.", vbCritical, bizName & " — Change Password"
            Exit Sub
        End If
    End If

    newPass = InputBox("Enter new password (minimum 6 characters):", bizName & " — Change Password")
    If Len(newPass) < 6 Then
        MsgBox "New password must be at least 6 characters long.", vbExclamation, bizName & " — Change Password"
        Exit Sub
    End If
    confirmPass = InputBox("Confirm new password:", bizName & " — Change Password")
    If newPass <> confirmPass Then
        MsgBox "Passwords do not match.", vbCritical, bizName & " — Change Password"
        Exit Sub
    End If

    If found > 0 Then
        wsUsers.Cells(found, 4).Value = newPass
    End If
    ' Keep Settings Admin Password synced when updating Admin
    If StrComp(targetUser, GetSettingValue("Admin Username", "admin"), vbTextCompare) = 0 Then
        Set wsSet = ThisWorkbook.Worksheets("Settings")
        For r = 5 To 25
            If Trim$(CStr(wsSet.Cells(r, 1).Value)) = "Admin Password (Change Me)" Then
                wsSet.Cells(r, 2).Value = newPass
                Exit For
            End If
        Next r
    End If
    RecordAuditEvent targetUser, "Change Password", "Success", "Password updated"
    MsgBox "Password changed successfully for '" & targetUser & "'.", vbInformation, bizName & " — Change Password"
End Sub

Private Function TryShowUserForm(ByVal formName As String) As Boolean
    On Error GoTo NotFound
    Dim uf As Object
    Set uf = VBA.UserForms.Add(formName)
    uf.Show
    TryShowUserForm = True
    Exit Function
NotFound:
    TryShowUserForm = False
End Function

Public Sub NewGrainReceipt()
    OpenSalesEntryForm
End Sub

Public Function FindNextDataRow(ByVal ws As Worksheet, ByVal keyCol As Long, Optional ByVal startRow As Long = 5) As Long
    Dim r As Long, lastR As Long, v As String
    lastR = ws.Cells(ws.Rows.Count, keyCol).End(xlUp).Row
    If lastR < startRow Then
        FindNextDataRow = startRow
        Exit Function
    End If
    For r = startRow To lastR
        v = UCase$(Trim$(CStr(ws.Cells(r, keyCol).Value)))
        If v = "" Then
            FindNextDataRow = r
            Exit Function
        End If
        If Left$(v, 5) = "TOTAL" Or v = "ACTIVE MONTHLY TOTAL" Or v = "NET BALANCE" Or v = "SUMMARY" Then
            FindNextDataRow = r
            Exit Function
        End If
    Next r
    FindNextDataRow = lastR + 1
End Function

Public Function EnsureWritableRow(ByVal ws As Worksheet, ByVal r As Long) As Long
    Dim v As String
    v = UCase$(Trim$(CStr(ws.Cells(r, 1).Value)))
    If Left$(v, 5) = "TOTAL" Or v = "ACTIVE MONTHLY TOTAL" Or v = "NET BALANCE" Or v = "SUMMARY" Then
        ws.Rows(r).Insert Shift:=xlDown
    End If
    EnsureWritableRow = r
End Function

Public Function SafeSheetEnd(ByVal sheetName As String, ByVal colIdx As Long, Optional ByVal minRow As Long = 25) As Long
    Dim ws As Worksheet, lastR As Long, r As Long, aVal As String, foundTotal As Boolean
    On Error GoTo Fallback
    Set ws = ThisWorkbook.Worksheets(sheetName)
    lastR = Application.WorksheetFunction.Max(ws.Cells(ws.Rows.Count, 1).End(xlUp).Row, ws.Cells(ws.Rows.Count, colIdx).End(xlUp).Row)
    foundTotal = False
    For r = 5 To lastR
        aVal = UCase$(Trim$(CStr(ws.Cells(r, 1).Value)))
        If aVal = "TOTAL" Or aVal = "SUMMARY TOTAL" Then
            lastR = r - 1
            foundTotal = True
            Exit For
        End If
    Next r
    If Not foundTotal And lastR < minRow Then lastR = minRow
    If lastR < 5 Then lastR = 5
    SafeSheetEnd = lastR
    Exit Function
Fallback:
    SafeSheetEnd = minRow
End Function

Public Sub ApplyRowLinkFormulas(ByVal ws As Worksheet, ByVal r As Long)
    Dim invEnd As Long, custEnd As Long, saleEnd As Long, purEnd As Long
    Dim posEnd As Long, credEnd As Long, usersEnd As Long, staffEnd As Long
    Dim expTotRow As Long, pDue As String, expR As Long, expLast As Long
    invEnd = SafeSheetEnd("Inventory", 2, 25)
    custEnd = SafeSheetEnd("Customers", 2, 25)
    saleEnd = SafeSheetEnd("Sales", 4, 25)
    purEnd = SafeSheetEnd("Stock Purchases", 4, 25)
    posEnd = SafeSheetEnd("POS & EFRIS", 4, 25)
    credEnd = SafeSheetEnd("Credit & Debtors", 4, 25)
    usersEnd = SafeSheetEnd("Users", 1, 20)
    staffEnd = SafeSheetEnd("Team & Payroll", 2, 20)

    Select Case ws.Name
        Case "Sales"
            ws.Cells(r, 6).Formula = "=IF(D" & r & "="""","""",IFERROR(INDEX('Inventory'!$I$5:$I$" & invEnd & ",MATCH(D" & r & ",'Inventory'!$B$5:$B$" & invEnd & ",0)),IFERROR(INDEX('Inventory'!$I$5:$I$" & invEnd & ",MATCH(D" & r & ",'Inventory'!$A$5:$A$" & invEnd & ",0)),"""")))"
            ws.Cells(r, 8).Formula = "=IF(AND(E" & r & "<>"""",F" & r & "<>""""),E" & r & "*F" & r & ","""")"
            ws.Cells(r, 9).Formula = "=IF(H" & r & "<>"""",H" & r & "*(IF(G" & r & "="""",0,G" & r & ")/100),"""")"
            ws.Cells(r, 10).Formula = "=IF(H" & r & "<>"""",H" & r & "+I" & r & ","""")"
            ws.Cells(r, 14).Formula = "=IF(C" & r & "="""","""",IFERROR(INDEX('Customers'!$E$5:$E$" & custEnd & ",MATCH(C" & r & ",'Customers'!$C$5:$C$" & custEnd & ",0)),IFERROR(INDEX('Customers'!$E$5:$E$" & custEnd & ",MATCH(C" & r & ",'Customers'!$B$5:$B$" & custEnd & ",0)),"""")))"
            ws.Cells(r, 15).Formula = "=IF(D" & r & "="""","""",IFERROR(INDEX('Inventory'!$A$5:$A$" & invEnd & ",MATCH(D" & r & ",'Inventory'!$B$5:$B$" & invEnd & ",0)),IFERROR(INDEX('Inventory'!$A$5:$A$" & invEnd & ",MATCH(D" & r & ",'Inventory'!$A$5:$A$" & invEnd & ",0)),"""")))"
            ws.Cells(r, 16).Formula = "=IF(D" & r & "="""","""",IFERROR(INDEX('Inventory'!$E$5:$E$" & invEnd & ",MATCH(D" & r & ",'Inventory'!$B$5:$B$" & invEnd & ",0)),IFERROR(INDEX('Inventory'!$E$5:$E$" & invEnd & ",MATCH(D" & r & ",'Inventory'!$A$5:$A$" & invEnd & ",0)),"""")))"
            ws.Cells(r, 17).Formula = "=IF(D" & r & "="""","""",IFERROR(INDEX('Inventory'!$I$5:$I$" & invEnd & ",MATCH(D" & r & ",'Inventory'!$B$5:$B$" & invEnd & ",0)),IFERROR(INDEX('Inventory'!$I$5:$I$" & invEnd & ",MATCH(D" & r & ",'Inventory'!$A$5:$A$" & invEnd & ",0)),"""")))"
            ws.Cells(r, 18).Formula = "=IF(OR(D" & r & "="""",J" & r & "=""""),"""",J" & r & "-IF(U" & r & "="""",0,U" & r & "))"
            ws.Cells(r, 19).Formula = "=IF(C" & r & "="""","""",IFERROR(INDEX('Customers'!$G$5:$G$" & custEnd & ",MATCH(C" & r & ",'Customers'!$C$5:$C$" & custEnd & ",0)),IFERROR(INDEX('Customers'!$G$5:$G$" & custEnd & ",MATCH(C" & r & ",'Customers'!$B$5:$B$" & custEnd & ",0)),"""")))"
            ws.Cells(r, 20).Formula = "=IF(D" & r & "="""","""",IFERROR(INDEX('Inventory'!$C$5:$C$" & invEnd & ",MATCH(D" & r & ",'Inventory'!$B$5:$B$" & invEnd & ",0)),IFERROR(INDEX('Inventory'!$C$5:$C$" & invEnd & ",MATCH(D" & r & ",'Inventory'!$A$5:$A$" & invEnd & ",0)),IFERROR(INDEX('Stock Purchases'!$F$5:$F$" & purEnd & ",MATCH(D" & r & ",'Stock Purchases'!$E$5:$E$" & purEnd & ",0)),IFERROR(INDEX('Stock Purchases'!$F$5:$F$" & purEnd & ",MATCH(D" & r & ",'Stock Purchases'!$D$5:$D$" & purEnd & ",0)),"""")))))"
            ws.Cells(r, 21).Formula = "=IF(OR(D" & r & "="""",E" & r & "=""""),"""",IFERROR(E" & r & "*INDEX('Inventory'!$H$5:$H$" & invEnd & ",MATCH(D" & r & ",'Inventory'!$B$5:$B$" & invEnd & ",0)),IFERROR(E" & r & "*INDEX('Inventory'!$H$5:$H$" & invEnd & ",MATCH(D" & r & ",'Inventory'!$A$5:$A$" & invEnd & ",0)),IFERROR(E" & r & "*INDEX('Stock Purchases'!$I$5:$I$" & purEnd & ",MATCH(D" & r & ",'Stock Purchases'!$E$5:$E$" & purEnd & ",0)),IFERROR(E" & r & "*INDEX('Stock Purchases'!$I$5:$I$" & purEnd & ",MATCH(D" & r & ",'Stock Purchases'!$D$5:$D$" & purEnd & ",0)),0)))))"
        Case "Stock Purchases"
            ws.Cells(r, 5).Formula = "=IF(D" & r & "="""","""",IFERROR(INDEX('Inventory'!$B$5:$B$" & invEnd & ",MATCH(D" & r & ",'Inventory'!$A$5:$A$" & invEnd & ",0)),""""))"
            ws.Cells(r, 6).Formula = "=IF(D" & r & "="""","""",IFERROR(INDEX('Inventory'!$C$5:$C$" & invEnd & ",MATCH(D" & r & ",'Inventory'!$A$5:$A$" & invEnd & ",0)),""""))"
            ws.Cells(r, 7).Formula = "=IF(D" & r & "="""","""",IFERROR(INDEX('Inventory'!$E$5:$E$" & invEnd & ",MATCH(D" & r & ",'Inventory'!$A$5:$A$" & invEnd & ",0)),""""))"
            ws.Cells(r, 10).Formula = "=IF(AND(H" & r & "<>"""",I" & r & "<>""""),H" & r & "*I" & r & ","""")"
            ws.Cells(r, 14).Formula = "=IF(D" & r & "="""","""",IFERROR(INDEX('Inventory'!$F$5:$F$" & invEnd & ",MATCH(D" & r & ",'Inventory'!$A$5:$A$" & invEnd & ",0)),""""))"
            ws.Cells(r, 15).Formula = "=IF(D" & r & "="""","""",IFERROR(INDEX('Inventory'!$L$5:$L$" & invEnd & ",MATCH(D" & r & ",'Inventory'!$A$5:$A$" & invEnd & ",0)),""""))"
            ws.Cells(r, 16).Formula = "=IF(D" & r & "="""","""",IFERROR(MAX(0,INDEX('Inventory'!$G$5:$G$" & invEnd & ",MATCH(D" & r & ",'Inventory'!$A$5:$A$" & invEnd & ",0))-INDEX('Inventory'!$F$5:$F$" & invEnd & ",MATCH(D" & r & ",'Inventory'!$A$5:$A$" & invEnd & ",0))),""""))"
            ws.Cells(r, 17).Formula = "=IF(OR(D" & r & "="""",I" & r & "=""""),"""",IFERROR(I" & r & "-INDEX('Inventory'!$H$5:$H$" & invEnd & ",MATCH(D" & r & ",'Inventory'!$A$5:$A$" & invEnd & ",0)),""""))"
        Case "Expenses"
            expLast = ws.Cells(ws.Rows.Count, 1).End(xlUp).Row
            expTotRow = 26
            For expR = 5 To expLast
                If UCase$(Trim$(CStr(ws.Cells(expR, 1).Value))) = "TOTAL" Then
                    expTotRow = expR
                    Exit For
                End If
            Next expR
            ws.Cells(r, 10).Formula = "=IF(F" & r & "="""","""",IF($F$" & expTotRow & ">0,F" & r & "/$F$" & expTotRow & ",0))"
            ws.Cells(r, 11).Formula = "=IF(D" & r & "="""","""",SUMIF($D$5:$D$" & (expTotRow - 1) & ",D" & r & ",$F$5:$F$" & (expTotRow - 1) & "))"
            ws.Cells(r, 12).Formula = "=IF(C" & r & "="""","""",SUMIF($C$5:$C$" & (expTotRow - 1) & ",C" & r & ",$F$5:$F$" & (expTotRow - 1) & "))"
        Case "Inventory"
            ws.Cells(r, 1).Formula = "=IF(B" & r & "="""","""",IF(TRIM('Settings'!$B$10)="""",""GRN-"",'Settings'!$B$10)&TEXT(100+COUNTIF(INDEX($B:$B,5):B" & r & ",""?*""),""000""))"
            ws.Cells(r, 10).Formula = "=IF(AND(F" & r & "<>"""",H" & r & "<>""""),F" & r & "*H" & r & ","""")"
            ws.Cells(r, 12).Formula = "=IF(F" & r & "="""","""",IF(T" & r & "<=0,""Out of Stock"",IF(T" & r & "<=IF(G" & r & "="""",0,G" & r & "),""Low Stock"",""In Stock"")))"
            ws.Cells(r, 14).Formula = "=IF(A" & r & "="""","""",SUMIFS('Stock Purchases'!$H$5:$H$" & purEnd & ",'Stock Purchases'!$D$5:$D$" & purEnd & ",A" & r & ",'Stock Purchases'!$L$5:$L$" & purEnd & ",""Received""))"
            ws.Cells(r, 15).Formula = "=IF(B" & r & "="""","""",SUMIFS('Sales'!$E$5:$E$" & saleEnd & ",'Sales'!$D$5:$D$" & saleEnd & ",B" & r & ")+IF(AND(A" & r & "<>"""",A" & r & "<>B" & r & "),SUMIFS('Sales'!$E$5:$E$" & saleEnd & ",'Sales'!$D$5:$D$" & saleEnd & ",A" & r & "),0))"
            ws.Cells(r, 16).Formula = "=IF(AND(I" & r & "<>"""",I" & r & ">0,H" & r & "<>""""),(I" & r & "-H" & r & ")/I" & r & ","""")"
            ws.Cells(r, 17).Formula = "=IF(F" & r & "="""","""",IF(T" & r & "<=IF(G" & r & "="""",0,G" & r & "),MAX(IF(G" & r & "="""",0,G" & r & ")*2-T" & r & ",0),0))"
            ws.Cells(r, 18).Formula = "=IF(AND(F" & r & "<>"""",I" & r & "<>""""),F" & r & "*I" & r & ","""")"
            ws.Cells(r, 19).Formula = "=IF(AND(R" & r & "<>"""",J" & r & "<>""""),R" & r & "-J" & r & ","""")"
            ws.Cells(r, 20).Formula = "=IF(F" & r & "="""","""",F" & r & "-IF(O" & r & "="""",0,O" & r & "))"
        Case "Customers"
            ws.Cells(r, 9).Formula = "=IF(AND(B" & r & "="""",C" & r & "=""""),"""",IF(C" & r & "<>"""",SUMIF('Sales'!$C$5:$C$" & saleEnd & ",C" & r & ",'Sales'!$J$5:$J$" & saleEnd & "),0)+IF(AND(B" & r & "<>"""",B" & r & "<>C" & r & "),SUMIF('Sales'!$C$5:$C$" & saleEnd & ",B" & r & ",'Sales'!$J$5:$J$" & saleEnd & "),0))"
            ws.Cells(r, 11).Formula = "=IF(AND(B" & r & "="""",C" & r & "=""""),"""",IF(C" & r & "<>"""",SUMIFS('Credit & Debtors'!$I$5:$I$" & credEnd & ",'Credit & Debtors'!$D$5:$D$" & credEnd & ",C" & r & "),0)+IF(AND(B" & r & "<>"""",B" & r & "<>C" & r & "),SUMIFS('Credit & Debtors'!$I$5:$I$" & credEnd & ",'Credit & Debtors'!$D$5:$D$" & credEnd & ",B" & r & "),0))"
            ws.Cells(r, 12).Formula = "=IF(AND(B" & r & "="""",C" & r & "=""""),"""",COUNTIFS('Sales'!$C$5:$C$" & saleEnd & ",IF(C" & r & "<>"""",C" & r & ",B" & r & "),'Sales'!$L$5:$L$" & saleEnd & ",""Pending"")+COUNTIFS('Sales'!$C$5:$C$" & saleEnd & ",IF(C" & r & "<>"""",C" & r & ",B" & r & "),'Sales'!$L$5:$L$" & saleEnd & ",""Overdue""))"
            ws.Cells(r, 13).Formula = "=IF(AND(B" & r & "="""",C" & r & "=""""),"""",IF(C" & r & "<>"""",SUMIF('POS & EFRIS'!$D$5:$D$" & posEnd & ",C" & r & ",'POS & EFRIS'!$I$5:$I$" & posEnd & "),0)+IF(AND(B" & r & "<>"""",B" & r & "<>C" & r & "),SUMIF('POS & EFRIS'!$D$5:$D$" & posEnd & ",B" & r & ",'POS & EFRIS'!$I$5:$I$" & posEnd & "),0))"
            ws.Cells(r, 14).Formula = "=IF(AND(B" & r & "="""",C" & r & "=""""),"""",IF(I" & r & "="""",0,I" & r & ")+IF(M" & r & "="""",0,M" & r & "))"
            ws.Cells(r, 15).Formula = "=IF(AND(B" & r & "="""",C" & r & "=""""),"""",IF(TRIM(C" & r & ")<>"""",C" & r & ",B" & r & "))"
        Case "Suppliers"
            ws.Cells(r, 1).Formula = "=IF(B" & r & "="""","""",""SUP-""&TEXT(ROW()-4,""000""))"
            ws.Cells(r, 9).Formula = "=IF(B" & r & "="""","""",COUNTIF('Stock Purchases'!$C$5:$C$" & purEnd & ",B" & r & "))"
            ws.Cells(r, 10).Formula = "=IF(B" & r & "="""","""",COUNTIF('Inventory'!$D$5:$D$" & invEnd & ",B" & r & "))"
            ws.Cells(r, 11).Formula = "=IF(B" & r & "="""","""",SUMIFS('Stock Purchases'!$J$5:$J$" & purEnd & ",'Stock Purchases'!$C$5:$C$" & purEnd & ",B" & r & ",'Stock Purchases'!$L$5:$L$" & purEnd & ",""<>Cancelled""))"
            ws.Cells(r, 12).Formula = "=IF(B" & r & "="""","""",IF(I" & r & "="""",0,I" & r & ")+IF(J" & r & "="""",0,J" & r & "))"
        Case "Team & Payroll"
            ws.Cells(r, 9).Formula = "=IF(G" & r & "="""","""",IF(H" & r & "=""Bi-Weekly"",G" & r & "*2.1667,IF(H" & r & "=""Hourly"",G" & r & "*160,G" & r & ")))"
            ws.Cells(r, 13).Formula = "=IF(B" & r & "="""","""",IFERROR(INDEX('Users'!$C$5:$C$" & usersEnd & ",MATCH(B" & r & ",'Users'!$B$5:$B$" & usersEnd & ",0)),""-""))"
            ws.Cells(r, 14).Formula = "=IF(B" & r & "="""","""",SUMIF('POS & EFRIS'!$F$5:$F$" & posEnd & ",B" & r & ",'POS & EFRIS'!$I$5:$I$" & posEnd & "))"
        Case "POS & EFRIS"
            ws.Cells(r, 8).Formula = "=IF(I" & r & "="""","""",IF(LEFT(G" & r & ",8)=""Standard"",ROUND(I" & r & "*18/118,0),0))"
            ws.Cells(r, 13).Formula = "=IF(D" & r & "="""","""",IFERROR(INDEX('Customers'!$E$5:$E$" & custEnd & ",MATCH(D" & r & ",'Customers'!$C$5:$C$" & custEnd & ",0)),IFERROR(INDEX('Customers'!$E$5:$E$" & custEnd & ",MATCH(D" & r & ",'Customers'!$B$5:$B$" & custEnd & ",0)),"""")))"
            ws.Cells(r, 14).Formula = "=IF(I" & r & "="""","""",I" & r & "-IF(H" & r & "="""",0,H" & r & "))"
            ws.Cells(r, 15).Formula = "=IF(F" & r & "="""","""",IFERROR(INDEX('Users'!$C$5:$C$" & usersEnd & ",MATCH(F" & r & ",'Users'!$B$5:$B$" & usersEnd & ",0)),IFERROR(INDEX('Users'!$C$5:$C$" & usersEnd & ",MATCH(F" & r & ",'Users'!$A$5:$A$" & usersEnd & ",0)),"""")))"
            ws.Cells(r, 16).Formula = "=IF(D" & r & "="""","""",IFERROR(SUMIFS('Credit & Debtors'!$I$5:$I$" & credEnd & ",'Credit & Debtors'!$D$5:$D$" & credEnd & ",D" & r & "),0))"
        Case "Accounts & Till"
            ws.Cells(r, 10).Formula = "=IF(F" & r & "="""","""",IF(E" & r & "=""Out"",-F" & r & ",F" & r & "))"
            ws.Cells(r, 11).Formula = "=IF(F" & r & "="""","""",SUMIF($E$5:E" & r & ",""In"",$F$5:F" & r & ")-SUMIF($E$5:E" & r & ",""Out"",$F$5:F" & r & "))"
            ws.Cells(r, 12).Formula = "=IF(OR(C" & r & "="""",F" & r & "=""""),"""",SUMIFS($F$5:F" & r & ",$C$5:C" & r & ",C" & r & ",$E$5:E" & r & ",""In"")-SUMIFS($F$5:F" & r & ",$C$5:C" & r & ",C" & r & ",$E$5:E" & r & ",""Out""))"
            ws.Cells(r, 13).Formula = "=IF(H" & r & "="""","""",IFERROR(INDEX('Users'!$C$5:$C$" & usersEnd & ",MATCH(H" & r & ",'Users'!$B$5:$B$" & usersEnd & ",0)),IFERROR(INDEX('Users'!$C$5:$C$" & usersEnd & ",MATCH(H" & r & ",'Users'!$A$5:$A$" & usersEnd & ",0)),"""")))"
        Case "Credit & Debtors"
            pDue = "IF(ISNUMBER(C" & r & "),C" & r & ",IFERROR(DATEVALUE(C" & r & "),""""))"
            ws.Cells(r, 5).Formula = "=IF(D" & r & "="""","""",IFERROR(INDEX('Customers'!$E$5:$E$" & custEnd & ",MATCH(D" & r & ",'Customers'!$C$5:$C$" & custEnd & ",0)),IFERROR(INDEX('Customers'!$E$5:$E$" & custEnd & ",MATCH(D" & r & ",'Customers'!$B$5:$B$" & custEnd & ",0)),"""")))"
            ws.Cells(r, 9).Formula = "=IF(G" & r & "<>"""",G" & r & "-IF(H" & r & "="""",0,H" & r & "),"""")"
            ws.Cells(r, 10).Formula = "=IF(G" & r & "="""","""",IF(I" & r & "<=0,""Paid"",IF(AND(" & pDue & "<>""""," & pDue & "<TODAY()),""Overdue"",IF(IF(H" & r & "="""",0,H" & r & ")>0,""Partial"",""Open""))))"
            ws.Cells(r, 11).Formula = "=IF(OR(G" & r & "="""",I" & r & "<=0),"""",IF(" & pDue & "="""","""",IF(" & pDue & "<TODAY(),""Overdue ""&(TODAY()-" & pDue & ")&""d"",""Due in ""&(" & pDue & "-TODAY())&""d"")))"
            ws.Cells(r, 12).Formula = "=IF(D" & r & "="""","""",IFERROR(INDEX('Customers'!$F$5:$F$" & custEnd & ",MATCH(D" & r & ",'Customers'!$C$5:$C$" & custEnd & ",0)),IFERROR(INDEX('Customers'!$F$5:$F$" & custEnd & ",MATCH(D" & r & ",'Customers'!$B$5:$B$" & custEnd & ",0)),"""")))"
            ws.Cells(r, 13).Formula = "=IF(D" & r & "="""","""",SUMIF('Sales'!$C$5:$C$" & saleEnd & ",D" & r & ",'Sales'!$J$5:$J$" & saleEnd & "))"
        Case "Users"
            ws.Cells(r, 15).Formula = "=IF(B" & r & "="""","""",IFERROR(INDEX('Team & Payroll'!$F$5:$F$" & staffEnd & ",MATCH(B" & r & ",'Team & Payroll'!$B$5:$B$" & staffEnd & ",0)),""""))"
            ws.Cells(r, 16).Formula = "=IF(A" & r & "="""","""",COUNTIF('POS & EFRIS'!$F$5:$F$" & posEnd & ",B" & r & ")+IF(B" & r & "<>A" & r & ",COUNTIF('POS & EFRIS'!$F$5:$F$" & posEnd & ",A" & r & "),0))"
            ws.Cells(r, 17).Formula = "=IF(A" & r & "="""","""",COUNTIF('AuditLog'!$B$5:$B$30,A" & r & "))"
            ws.Cells(r, 18).Formula = "=IF(A" & r & "="""","""",IF(E" & r & "=""Active"",IF(D" & r & "="""",""Needs Password"",""Ready""),""Locked""))"
    End Select
End Sub

Public Sub HandleWorkbookSheetChange(ByVal Sh As Object, ByVal Target As Range)
    Dim ws As Worksheet, dataEnd As Long, cell As Range, r As Long
    Dim processedRows As String, rowKey As String, colNum As Long
    Dim savedPrice As Variant, preservePrice As Boolean
    Dim countDone As Long
    On Error GoTo CleanExit
    If Target Is Nothing Then Exit Sub
    Set ws = Sh
    Select Case ws.Name
        Case "Sales", "Stock Purchases", "Expenses", "Inventory", "Customers", "Suppliers", _
             "Team & Payroll", "POS & EFRIS", "Accounts & Till", "Credit & Debtors", "Users"
        Case Else
            Exit Sub
    End Select
    dataEnd = SafeSheetEnd(ws.Name, 2, 5)
    If Target.Row > dataEnd Or (Target.Row + Target.Rows.Count - 1) < 5 Then
        Application.Calculate
        Exit Sub
    End If
    Application.EnableEvents = False
    processedRows = "|"
    countDone = 0
    For Each cell In Target.Cells
        r = cell.Row
        If r >= 5 And r <= dataEnd Then
            rowKey = "|" & CStr(r) & "|"
            If InStr(1, processedRows, rowKey, vbBinaryCompare) = 0 Then
                processedRows = processedRows & CStr(r) & "|"
                countDone = countDone + 1
                If countDone > 100 Then Exit For
                preservePrice = False
                If ws.Name = "Sales" Then
                    colNum = Target.Column
                    If ws.Cells(r, 6).Value <> "" And Not ws.Cells(r, 6).HasFormula Then
                        If Not (colNum <= 4 And (colNum + Target.Columns.Count - 1) >= 4) Then
                            preservePrice = True
                            savedPrice = ws.Cells(r, 6).Value
                        End If
                    End If
                End If
                ApplyRowLinkFormulas ws, r
                If preservePrice Then ws.Cells(r, 6).Value = savedPrice
                If ws.Name = "Stock Purchases" And cell.Column = 3 Then
                    EnsureSupplierExists CStr(ws.Cells(r, 3).Value), CStr(ws.Cells(r, 6).Value), "Auto-added from Stock Purchases"
                ElseIf ws.Name = "Inventory" And cell.Column = 4 Then
                    EnsureSupplierExists CStr(ws.Cells(r, 4).Value), CStr(ws.Cells(r, 3).Value), "Auto-added from Inventory"
                End If
            End If
        End If
    Next cell
    Application.Calculate
CleanExit:
    Application.EnableEvents = True
End Sub

Public Sub EnsureSupplierExists(ByVal rawName As String, Optional ByVal cat As String = "", Optional ByVal srcNote As String = "")
    Dim wsSup As Worksheet, supName As String, supEnd As Long, r As Long, nr As Long
    supName = Trim$(rawName)
    If supName = "" Then Exit Sub
    Set wsSup = Nothing
    On Error Resume Next
    Set wsSup = ThisWorkbook.Worksheets("Suppliers")
    On Error GoTo 0
    If wsSup Is Nothing Then Exit Sub
    supEnd = SafeSheetEnd("Suppliers", 2, 5)
    For r = 5 To supEnd
        If UCase$(Trim$(CStr(wsSup.Cells(r, 2).Value))) = UCase$(supName) Then Exit Sub
    Next r
    nr = EnsureWritableRow(wsSup, FindNextDataRow(wsSup, 2, 5))
    wsSup.Cells(nr, 2).Value = supName
    If Trim$(cat) <> "" Then wsSup.Cells(nr, 7).Value = Trim$(cat)
    wsSup.Cells(nr, 8).Value = "Active"
    If Trim$(srcNote) <> "" Then wsSup.Cells(nr, 13).Value = Trim$(srcNote)
    ApplyRowLinkFormulas wsSup, nr
End Sub

Public Sub PopulateSupplierCombo(ByVal cbo As Object)
    Dim keys() As String, counts() As Long, n As Long
    Dim wsP As Worksheet, wsI As Worksheet, wsS As Worksheet
    Dim r As Long, endR As Long, nm As String, idx As Long, found As Long
    Dim i As Long, j As Long, tmpK As String, tmpC As Long
    On Error Resume Next
    cbo.Clear
    n = 0
    Set wsS = ThisWorkbook.Worksheets("Suppliers")
    If Not wsS Is Nothing Then
        endR = SafeSheetEnd("Suppliers", 2, 5)
        For r = 5 To endR
            nm = Trim$(CStr(wsS.Cells(r, 2).Value))
            If nm <> "" And UCase$(Trim$(CStr(wsS.Cells(r, 8).Value))) <> "INACTIVE" Then
                found = -1
                For idx = 0 To n - 1
                    If UCase$(keys(idx)) = UCase$(nm) Then found = idx: Exit For
                Next idx
                If found = -1 Then
                    ReDim Preserve keys(0 To n)
                    ReDim Preserve counts(0 To n)
                    keys(n) = nm: counts(n) = 0: n = n + 1
                End If
            End If
        Next r
    End If
    Set wsP = ThisWorkbook.Worksheets("Stock Purchases")
    If Not wsP Is Nothing Then
        endR = SafeSheetEnd("Stock Purchases", 2, 5)
        For r = 5 To endR
            nm = Trim$(CStr(wsP.Cells(r, 3).Value))
            If nm <> "" Then
                found = -1
                For idx = 0 To n - 1
                    If UCase$(keys(idx)) = UCase$(nm) Then found = idx: Exit For
                Next idx
                If found = -1 Then
                    ReDim Preserve keys(0 To n)
                    ReDim Preserve counts(0 To n)
                    keys(n) = nm: counts(n) = 1: n = n + 1
                Else
                    counts(found) = counts(found) + 1
                End If
            End If
        Next r
    End If
    Set wsI = ThisWorkbook.Worksheets("Inventory")
    If Not wsI Is Nothing Then
        endR = SafeSheetEnd("Inventory", 2, 5)
        For r = 5 To endR
            nm = Trim$(CStr(wsI.Cells(r, 4).Value))
            If nm <> "" Then
                found = -1
                For idx = 0 To n - 1
                    If UCase$(keys(idx)) = UCase$(nm) Then found = idx: Exit For
                Next idx
                If found = -1 Then
                    ReDim Preserve keys(0 To n)
                    ReDim Preserve counts(0 To n)
                    keys(n) = nm: counts(n) = 1: n = n + 1
                Else
                    counts(found) = counts(found) + 1
                End If
            End If
        Next r
    End If
    For i = 0 To n - 2
        For j = i + 1 To n - 1
            If counts(j) > counts(i) Or (counts(j) = counts(i) And StrComp(keys(j), keys(i), vbTextCompare) < 0) Then
                tmpC = counts(i): counts(i) = counts(j): counts(j) = tmpC
                tmpK = keys(i): keys(i) = keys(j): keys(j) = tmpK
            End If
        Next j
    Next i
    For i = 0 To n - 1
        cbo.AddItem keys(i)
    Next i
    On Error GoTo 0
End Sub

Public Sub RecalculateAllSheets()
    Dim sheetNames As Variant, sName As Variant, ws As Worksheet
    Dim r As Long, endR As Long, prevEvents As Boolean
    Dim savedPrice As Variant, keepPrice As Boolean
    prevEvents = Application.EnableEvents
    Application.EnableEvents = False
    On Error GoTo DoneRecalc
    sheetNames = Array("Sales", "Stock Purchases", "Expenses", "Inventory", "Customers", "Suppliers", _
                       "Team & Payroll", "POS & EFRIS", "Accounts & Till", "Credit & Debtors", "Users")
    For Each sName In sheetNames
        Set ws = Nothing
        On Error Resume Next
        Set ws = ThisWorkbook.Worksheets(CStr(sName))
        On Error GoTo DoneRecalc
        If Not ws Is Nothing Then
            endR = SafeSheetEnd(ws.Name, 2, 5)
            For r = 5 To endR
                keepPrice = False
                If ws.Name = "Sales" Then
                    If ws.Cells(r, 6).Value <> "" And Not ws.Cells(r, 6).HasFormula Then
                        keepPrice = True
                        savedPrice = ws.Cells(r, 6).Value
                    End If
                End If
                ApplyRowLinkFormulas ws, r
                If keepPrice Then ws.Cells(r, 6).Value = savedPrice
            Next r
        End If
    Next sName
    Application.CalculateFullRebuild
DoneRecalc:
    Application.EnableEvents = prevEvents
End Sub

Public Sub OpenActiveSheetDataForm()
    ' Smart launcher: opens the matching branded UserForm (or prompt fallback) for the active sheet
    Select Case ActiveSheet.Name
        Case "Sales": OpenSalesEntryForm
        Case "Stock Purchases": OpenPurchaseEntryForm
        Case "Expenses": OpenExpenseEntryForm
        Case "Inventory": OpenInventoryEntryForm
        Case "Customers": OpenCustomerEntryForm
        Case "Team & Payroll": OpenStaffEntryForm
        Case "POS & EFRIS": OpenPosEntryForm
        Case "Accounts & Till": OpenAccountEntryForm
        Case "Credit & Debtors": OpenCreditEntryForm
        Case "Users": ManageUsersFromLogin
        Case "Business Profile": OpenBusinessProfileForm
        Case "Settings": OpenSettingsForm
        Case Else
            MsgBox "Open any operational sheet (Sales, Stock Purchases, Expenses, Inventory, Customers, Team & Payroll, POS & EFRIS, Accounts & Till, Credit & Debtors, Users, Business Profile, or Settings) to use its Data Entry Form.", _
                   vbInformation, "Data Entry Form"
    End Select
End Sub

Public Sub OpenPosEntryForm()
    If TryShowUserForm("frmPosEntry") Then Exit Sub
    MsgBox "Run 'BuildAllWorkbookForms' (Alt + F8) to enable the visual POS & EFRIS Entry Form.", vbInformation, "POS & EFRIS Form"
End Sub

Public Sub OpenAccountEntryForm()
    If TryShowUserForm("frmAccountEntry") Then Exit Sub
    MsgBox "Run 'BuildAllWorkbookForms' (Alt + F8) to enable the visual Accounts & Till Entry Form.", vbInformation, "Accounts Entry Form"
End Sub

Public Sub OpenCreditEntryForm()
    If TryShowUserForm("frmCreditEntry") Then Exit Sub
    MsgBox "Run 'BuildAllWorkbookForms' (Alt + F8) to enable the visual Credit & Debtors Entry Form.", vbInformation, "Credit Entry Form"
End Sub

Public Sub OpenSalesEntryForm()
    If TryShowUserForm("frmSalesEntry") Then Exit Sub
    Dim ws As Worksheet, nextRow As Long, prefix As String, invNo As String
    Dim cust As String, itemDesc As String, qtyVal As String, priceVal As String
    Dim taxVal As String, payMethod As String, statusVal As String, notesVal As String

    Set ws = ThisWorkbook.Worksheets("Sales")
    prefix = GetSettingValue("Receipt Prefix", "RCP-")
    nextRow = FindNextDataRow(ws, 1, 5)
    invNo = InputBox("Receipt / Invoice No.:", "Sales Data Entry Form", prefix & CStr(1001 + (nextRow - 5)))
    If Trim$(invNo) = "" Then Exit Sub

    Dim custWs As Worksheet, cLast As Long, cr As Long, cName As String
    Dim custList As String, custCount As Long, custNames(1 To 200) As String
    custList = "": custCount = 0
    On Error Resume Next
    Set custWs = ThisWorkbook.Worksheets("Customers")
    If Not custWs Is Nothing Then
        cLast = Application.WorksheetFunction.Max(custWs.Cells(custWs.Rows.Count, 2).End(xlUp).Row, custWs.Cells(custWs.Rows.Count, 3).End(xlUp).Row)
        For cr = 5 To cLast
            cName = Trim$(CStr(custWs.Cells(cr, 3).Value))
            If cName = "" Then cName = Trim$(CStr(custWs.Cells(cr, 2).Value))
            If cName <> "" And custCount < 200 Then
                custCount = custCount + 1
                custNames(custCount) = cName
                If custCount <= 8 Then custList = custList & vbCrLf & CStr(custCount) & ". " & cName
            End If
        Next cr
    End If
    On Error GoTo 0
    cust = InputBox("Select customer number or type Customer Name:" & custList, "Sales Data Entry Form", IIf(custCount > 0, "1", "Walk-in Customer"))
    If Trim$(cust) = "" Then Exit Sub
    If IsNumeric(Trim$(cust)) Then
        If CLng(Val(Trim$(cust))) >= 1 And CLng(Val(Trim$(cust))) <= custCount Then
            cust = custNames(CLng(Val(Trim$(cust))))
        End If
    End If
    itemDesc = InputBox("Item / Produce Description:", "Sales Data Entry Form")
    If Trim$(itemDesc) = "" Then Exit Sub
    qtyVal = InputBox("Quantity:", "Sales Data Entry Form", "1")
    priceVal = InputBox("Unit Price (leave blank to auto-link from Inventory Selling Price):", "Sales Data Entry Form", "")
    taxVal = InputBox("Tax Rate (%):", "Sales Data Entry Form", "0")
    payMethod = InputBox("Payment Method (Mobile Money / Cash / Bank Transfer / Card / Check):", "Sales Data Entry Form", "Mobile Money")
    statusVal = InputBox("Payment Status (Paid / Pending / Overdue):", "Sales Data Entry Form", "Paid")
    notesVal = InputBox("Notes (optional):", "Sales Data Entry Form", "")

    ws.Activate
    nextRow = EnsureWritableRow(ws, nextRow)
    ws.Cells(nextRow, 1).Value = Trim$(invNo)
    ws.Cells(nextRow, 2).Value = Format$(Date, "yyyy-mm-dd")
    ws.Cells(nextRow, 3).Value = Trim$(cust)
    ws.Cells(nextRow, 4).Value = Trim$(itemDesc)
    ws.Cells(nextRow, 5).Value = Val(qtyVal)
    ws.Cells(nextRow, 7).Value = Val(taxVal)
    ws.Cells(nextRow, 11).Value = Trim$(payMethod)
    ws.Cells(nextRow, 12).Value = Trim$(statusVal)
    ws.Cells(nextRow, 13).Value = Trim$(notesVal)
    ApplyRowLinkFormulas ws, nextRow
    If Trim$(priceVal) <> "" And Val(priceVal) > 0 Then
        Dim invWs As Worksheet, invLast As Long, ir As Long, invMatched As Boolean, invSell As Double
        invMatched = False: invSell = 0
        Set invWs = ThisWorkbook.Worksheets("Inventory")
        invLast = SafeSheetEnd("Inventory", 2, 5)
        For ir = 5 To invLast
            If StrComp(Trim$(CStr(invWs.Cells(ir, 2).Value)), Trim$(itemDesc), vbTextCompare) = 0 _
               Or StrComp(Trim$(CStr(invWs.Cells(ir, 1).Value)), Trim$(itemDesc), vbTextCompare) = 0 Then
                invMatched = True
                invSell = Val(invWs.Cells(ir, 9).Value)
                Exit For
            End If
        Next ir
        If Not invMatched Or Abs(Val(priceVal) - invSell) > 0.001 Then
            ws.Cells(nextRow, 6).Value = Val(priceVal)
        End If
    End If
    ws.Cells(nextRow, 1).Select
    RecordAuditEvent GetSettingValue("Admin Username", "admin"), "Add Sale", "Success", invNo
    MsgBox "Sale " & invNo & " saved to row " & nextRow & ".", vbInformation, "Sales Data Entry Form"
End Sub

Public Sub OpenPurchaseEntryForm()
    If TryShowUserForm("frmPurchaseEntry") Then Exit Sub
    ' Records a Stock Purchase and directly updates matching SKU stock on Inventory when Status = Received
    Dim wsPur As Worksheet, wsInv As Worksheet, nextRow As Long, poNo As String
    Dim sku As String, supplier As String, qtyNum As Double, costNum As Double
    Dim payMethod As String, statusVal As String, notesVal As String
    Dim invLast As Long, r As Long, foundRow As Long, invEnd As Long

    Set wsPur = ThisWorkbook.Worksheets("Stock Purchases")
    Set wsInv = ThisWorkbook.Worksheets("Inventory")
    nextRow = FindNextDataRow(wsPur, 1, 5)
    invLast = SafeSheetEnd("Inventory", 2, 5)
    invEnd = invLast

    poNo = InputBox("PO No.:", "Stock Purchase Data Entry Form", "PO-" & CStr(3001 + (nextRow - 5)))
    If Trim$(poNo) = "" Then Exit Sub
    sku = InputBox("Inventory SKU Code (e.g. GRN-101):", "Stock Purchase Data Entry Form")
    If Trim$(sku) = "" Then Exit Sub
    supplier = InputBox("Supplier / Farm Source:", "Stock Purchase Data Entry Form")
    qtyNum = Val(InputBox("Quantity Purchased:", "Stock Purchase Data Entry Form", "1"))
    If qtyNum <= 0 Then Exit Sub
    costNum = Val(InputBox("Unit Cost:", "Stock Purchase Data Entry Form", "0"))
    payMethod = InputBox("Payment Method (Mobile Money / Cash / Bank Transfer / Corporate Card / Check):", "Stock Purchase Data Entry Form", "Mobile Money")
    statusVal = InputBox("Status (Received / Ordered / Cancelled):", "Stock Purchase Data Entry Form", "Received")
    notesVal = InputBox("Notes (optional):", "Stock Purchase Data Entry Form", "")

    wsPur.Activate
    nextRow = EnsureWritableRow(wsPur, nextRow)
    wsPur.Cells(nextRow, 1).Value = Trim$(poNo)
    wsPur.Cells(nextRow, 2).Value = Format$(Date, "yyyy-mm-dd")
    wsPur.Cells(nextRow, 3).Value = Trim$(supplier)
    wsPur.Cells(nextRow, 4).Value = UCase$(Trim$(sku))
    wsPur.Cells(nextRow, 8).Value = qtyNum
    wsPur.Cells(nextRow, 9).Value = costNum
    wsPur.Cells(nextRow, 11).Value = Trim$(payMethod)
    wsPur.Cells(nextRow, 12).Value = Trim$(statusVal)
    wsPur.Cells(nextRow, 13).Value = Trim$(notesVal)
    ApplyRowLinkFormulas wsPur, nextRow
    EnsureSupplierExists supplier, CStr(wsPur.Cells(nextRow, 6).Value), "Auto-added from Purchase " & poNo

    foundRow = 0
    If LCase$(Trim$(statusVal)) = "received" Then
        For r = 5 To invLast
            If UCase$(Trim$(CStr(wsInv.Cells(r, 1).Value))) = UCase$(Trim$(sku)) Then
                foundRow = r
                Exit For
            End If
        Next r
        If foundRow > 0 Then
            wsInv.Cells(foundRow, 6).Value = Val(wsInv.Cells(foundRow, 6).Value) + qtyNum
            If costNum > 0 Then wsInv.Cells(foundRow, 8).Value = costNum
            If Trim$(CStr(wsInv.Cells(foundRow, 4).Value)) = "" And Trim$(supplier) <> "" Then
                wsInv.Cells(foundRow, 4).Value = Trim$(supplier)
            End If
        End If
    End If

    wsPur.Cells(nextRow, 1).Select
    RecordAuditEvent GetSettingValue("Admin Username", "admin"), "Add Purchase", "Success", poNo & " (" & statusVal & ")"
    If foundRow > 0 Then
        MsgBox "Purchase " & poNo & " saved and Inventory SKU " & UCase$(Trim$(sku)) & " increased by " & qtyNum & ".", vbInformation, "Stock Synced"
    Else
        MsgBox "Purchase " & poNo & " saved to row " & nextRow & ".", vbInformation, "Stock Purchase Form"
    End If
End Sub

Public Sub OpenExpenseEntryForm()
    If TryShowUserForm("frmExpenseEntry") Then Exit Sub
    Dim ws As Worksheet, nextRow As Long, refNo As String
    Dim vendor As String, cat As String, desc As String, amt As Double
    Dim payMethod As String, statusVal As String, notesVal As String

    Set ws = ThisWorkbook.Worksheets("Expenses")
    nextRow = FindNextDataRow(ws, 1, 5)
    refNo = InputBox("Expense Ref No.:", "Expense Data Entry Form", "EXP-" & CStr(2001 + (nextRow - 5)))
    If Trim$(refNo) = "" Then Exit Sub
    vendor = InputBox("Vendor / Payee:", "Expense Data Entry Form")
    If Trim$(vendor) = "" Then Exit Sub
    cat = InputBox("Category (e.g. Market Stall Rent, Transport & Boda, Utilities & Water):", "Expense Data Entry Form", "Transport & Boda")
    desc = InputBox("Description:", "Expense Data Entry Form")
    amt = Val(InputBox("Amount:", "Expense Data Entry Form", "0"))
    payMethod = InputBox("Payment Method (Mobile Money / Cash / Bank Transfer / Corporate Card / Check):", "Expense Data Entry Form", "Mobile Money")
    statusVal = InputBox("Status (Paid / Pending / Scheduled):", "Expense Data Entry Form", "Paid")
    notesVal = InputBox("Notes / Receipt Ref (optional):", "Expense Data Entry Form", "")

    ws.Activate
    nextRow = EnsureWritableRow(ws, nextRow)
    ws.Cells(nextRow, 1).Value = Trim$(refNo)
    ws.Cells(nextRow, 2).Value = Format$(Date, "yyyy-mm-dd")
    ws.Cells(nextRow, 3).Value = Trim$(vendor)
    ws.Cells(nextRow, 4).Value = Trim$(cat)
    ws.Cells(nextRow, 5).Value = Trim$(desc)
    ws.Cells(nextRow, 6).Value = amt
    ws.Cells(nextRow, 7).Value = Trim$(payMethod)
    ws.Cells(nextRow, 8).Value = Trim$(statusVal)
    ws.Cells(nextRow, 9).Value = Trim$(notesVal)
    ApplyRowLinkFormulas ws, nextRow
    ws.Cells(nextRow, 1).Select
    RecordAuditEvent GetSettingValue("Admin Username", "admin"), "Add Expense", "Success", refNo
    MsgBox "Expense " & refNo & " saved to row " & nextRow & ".", vbInformation, "Expense Data Entry Form"
End Sub

Public Sub OpenInventoryEntryForm()
    If TryShowUserForm("frmInventoryEntry") Then Exit Sub
    Dim ws As Worksheet, wsPur As Worksheet, nextRow As Long, prefix As String
    Dim sku As String, prodName As String, cat As String, supplier As String
    Dim unitVal As String, qtyNum As Double, reorderNum As Double
    Dim costNum As Double, sellNum As Double, locVal As String, notesVal As String
    Dim purLast As Long, purEnd As Long

    Set ws = ThisWorkbook.Worksheets("Inventory")
    Set wsPur = ThisWorkbook.Worksheets("Stock Purchases")
    prefix = GetSettingValue("SKU Prefix", "GRN-")
    nextRow = FindNextDataRow(ws, 2, 5)
    purLast = wsPur.Cells(wsPur.Rows.Count, 1).End(xlUp).Row
    purEnd = IIf(purLast < 25, 25, purLast)

    sku = prefix & CStr(101 + Application.WorksheetFunction.CountIf(ws.Range("B5:B" & IIf(nextRow > 5, nextRow - 1, 5)), "?*"))
    prodName = InputBox("Product Name (SKU auto-numbers cleanly as " & sku & "):", "Inventory Data Entry Form")
    If Trim$(prodName) = "" Then Exit Sub
    cat = InputBox("Category (e.g. Maize & Posho, Beans & Peas, Rice):", "Inventory Data Entry Form", "Beans & Peas")
    supplier = InputBox("Default Supplier:", "Inventory Data Entry Form", "")
    unitVal = InputBox("Unit (Kg / 50kg Bag / 100kg Bag / Tin (20L) / Sack):", "Inventory Data Entry Form", "Kg")
    qtyNum = Val(InputBox("Opening Quantity on Hand:", "Inventory Data Entry Form", "0"))
    reorderNum = Val(InputBox("Reorder Level:", "Inventory Data Entry Form", "5"))
    costNum = Val(InputBox("Unit Cost:", "Inventory Data Entry Form", "0"))
    sellNum = Val(InputBox("Selling Price:", "Inventory Data Entry Form", "0"))
    locVal = InputBox("Storage Location / Bin:", "Inventory Data Entry Form", "")
    notesVal = InputBox("Notes (optional):", "Inventory Data Entry Form", "")

    ws.Activate
    nextRow = EnsureWritableRow(ws, nextRow)
    ws.Cells(nextRow, 2).Value = Trim$(prodName)
    ws.Cells(nextRow, 3).Value = Trim$(cat)
    ws.Cells(nextRow, 4).Value = Trim$(supplier)
    ws.Cells(nextRow, 5).Value = Trim$(unitVal)
    ws.Cells(nextRow, 6).Value = qtyNum
    ws.Cells(nextRow, 7).Value = reorderNum
    ws.Cells(nextRow, 8).Value = costNum
    ws.Cells(nextRow, 9).Value = sellNum
    ws.Cells(nextRow, 11).Value = Trim$(locVal)
    ws.Cells(nextRow, 13).Value = Trim$(notesVal)
    ApplyRowLinkFormulas ws, nextRow
    EnsureSupplierExists supplier, cat, "Auto-added from Inventory " & CStr(ws.Cells(nextRow, 1).Value)
    sku = CStr(ws.Cells(nextRow, 1).Value)
    ws.Cells(nextRow, 1).Select
    RecordAuditEvent GetSettingValue("Admin Username", "admin"), "Add Inventory", "Success", sku
    MsgBox "SKU " & sku & " saved to row " & nextRow & ".", vbInformation, "Inventory Data Entry Form"
End Sub

Public Sub OpenCustomerEntryForm()
    If TryShowUserForm("frmCustomerEntry") Then Exit Sub
    Dim ws As Worksheet, wsSales As Worksheet, nextRow As Long, code As String
    Dim fullName As String, company As String, email As String, phone As String
    Dim locVal As String, seg As String, statusVal As String, notesVal As String
    Dim saleLast As Long, saleEnd As Long

    Set ws = ThisWorkbook.Worksheets("Customers")
    Set wsSales = ThisWorkbook.Worksheets("Sales")
    nextRow = FindNextDataRow(ws, 1, 5)
    saleLast = SafeSheetEnd("Sales", 4, 5)
    saleEnd = saleLast

    code = InputBox("Customer ID:", "Customer Data Entry Form", "CUS-" & Format$(nextRow - 4, "000"))
    If Trim$(code) = "" Then Exit Sub
    fullName = InputBox("Contact Name:", "Customer Data Entry Form")
    If Trim$(fullName) = "" Then Exit Sub
    company = InputBox("Company / Shop Name (optional):", "Customer Data Entry Form", "")
    email = InputBox("Email (optional):", "Customer Data Entry Form", "")
    phone = InputBox("Phone:", "Customer Data Entry Form", "")
    locVal = InputBox("Location / Area:", "Customer Data Entry Form", "")
    seg = InputBox("Segment (Retail / SMB / Enterprise / Partner):", "Customer Data Entry Form", "Retail")
    statusVal = InputBox("Status (Active / Lead / Inactive):", "Customer Data Entry Form", "Active")
    notesVal = InputBox("Notes (optional):", "Customer Data Entry Form", "")

    ws.Activate
    nextRow = EnsureWritableRow(ws, nextRow)
    ws.Cells(nextRow, 1).Value = Trim$(code)
    ws.Cells(nextRow, 2).Value = Trim$(fullName)
    ws.Cells(nextRow, 3).Value = Trim$(company)
    ws.Cells(nextRow, 4).Value = Trim$(email)
    ws.Cells(nextRow, 5).Value = Trim$(phone)
    ws.Cells(nextRow, 6).Value = Trim$(locVal)
    ws.Cells(nextRow, 7).Value = Trim$(seg)
    ws.Cells(nextRow, 8).Value = Trim$(statusVal)
    ws.Cells(nextRow, 10).Value = Trim$(notesVal)
    ApplyRowLinkFormulas ws, nextRow
    ws.Cells(nextRow, 1).Select
    RecordAuditEvent GetSettingValue("Admin Username", "admin"), "Add Customer", "Success", code
    MsgBox "Customer " & fullName & " saved to row " & nextRow & ".", vbInformation, "Customer Data Entry Form"
End Sub

Public Sub OpenStaffEntryForm()
    If TryShowUserForm("frmStaffEntry") Then Exit Sub
    Dim ws As Worksheet, nextRow As Long, empCode As String
    Dim fullName As String, roleVal As String, dept As String
    Dim email As String, phone As String, payRate As Double
    Dim freq As String, statusVal As String, notesVal As String

    Set ws = ThisWorkbook.Worksheets("Team & Payroll")
    nextRow = FindNextDataRow(ws, 1, 5)
    empCode = InputBox("Employee ID:", "Staff Data Entry Form", "EMP-" & Format$(nextRow - 4, "00"))
    If Trim$(empCode) = "" Then Exit Sub
    fullName = InputBox("Full Name:", "Staff Data Entry Form")
    If Trim$(fullName) = "" Then Exit Sub
    roleVal = InputBox("Job Title / Role:", "Staff Data Entry Form")
    dept = InputBox("Department (Management / Shop Counter / Stock & Weighing / Milling / Delivery & Boda / Bookkeeping):", "Staff Data Entry Form", "Shop Counter")
    email = InputBox("Email (optional):", "Staff Data Entry Form", "")
    phone = InputBox("Phone:", "Staff Data Entry Form", "")
    payRate = Val(InputBox("Pay Rate:", "Staff Data Entry Form", "0"))
    freq = InputBox("Pay Frequency (Monthly / Bi-Weekly / Hourly):", "Staff Data Entry Form", "Monthly")
    statusVal = InputBox("Status (Active / On Leave / Inactive):", "Staff Data Entry Form", "Active")
    notesVal = InputBox("Notes (optional):", "Staff Data Entry Form", "")

    ws.Activate
    nextRow = EnsureWritableRow(ws, nextRow)
    ws.Cells(nextRow, 1).Value = Trim$(empCode)
    ws.Cells(nextRow, 2).Value = Trim$(fullName)
    ws.Cells(nextRow, 3).Value = Trim$(roleVal)
    ws.Cells(nextRow, 4).Value = Trim$(dept)
    ws.Cells(nextRow, 5).Value = Trim$(email)
    ws.Cells(nextRow, 6).Value = Trim$(phone)
    ws.Cells(nextRow, 7).Value = payRate
    ws.Cells(nextRow, 8).Value = Trim$(freq)
    ws.Cells(nextRow, 10).Value = Trim$(statusVal)
    ws.Cells(nextRow, 11).Value = Format$(Date, "yyyy-mm-dd")
    ws.Cells(nextRow, 12).Value = Trim$(notesVal)
    ApplyRowLinkFormulas ws, nextRow
    ws.Cells(nextRow, 1).Select
    RecordAuditEvent GetSettingValue("Admin Username", "admin"), "Add Staff", "Success", empCode
    MsgBox "Team member " & fullName & " saved to row " & nextRow & ".", vbInformation, "Staff Data Entry Form"
End Sub

Public Sub OpenBusinessProfileForm()
    Dim ws As Worksheet, newName As String, newPhone As String, newHours As String
    Set ws = ThisWorkbook.Worksheets("Business Profile")
    ws.Activate
    newName = InputBox("Business Legal Name (auto-updates Settings, Dashboard & Login):", "Business Profile Form", CStr(ws.Range("B5").Value))
    If Trim$(newName) <> "" Then ws.Range("B5").Value = Trim$(newName)
    newPhone = InputBox("Business Phone (auto-updates Settings, Dashboard & Login):", "Business Profile Form", CStr(ws.Range("B20").Value))
    If Trim$(newPhone) <> "" Then ws.Range("B20").Value = Trim$(newPhone)
    newHours = InputBox("Business Hours:", "Business Profile Form", CStr(ws.Range("B23").Value))
    If Trim$(newHours) <> "" Then ws.Range("B23").Value = Trim$(newHours)
    RecordAuditEvent GetSettingValue("Admin Username", "admin"), "Update Profile", "Success", "Updated via form"
    MsgBox "Business Profile updated. Settings, Dashboard & Login refreshed automatically via formulas.", vbInformation, "Business Profile Form"
End Sub

Public Sub OpenSettingsForm()
    Dim ws As Worksheet, newWelcome As String, newRcptPrefix As String, newSkuPrefix As String, newUser As String
    Set ws = ThisWorkbook.Worksheets("Settings")
    ws.Activate
    newWelcome = InputBox("Login Welcome Message:", "Settings Form", CStr(ws.Range("B7").Value))
    If Trim$(newWelcome) <> "" Then ws.Range("B7").Value = Trim$(newWelcome)
    newRcptPrefix = InputBox("Receipt / Invoice Auto-Prefix:", "Settings Form", CStr(ws.Range("B9").Value))
    If Trim$(newRcptPrefix) <> "" Then ws.Range("B9").Value = Trim$(newRcptPrefix)
    newSkuPrefix = InputBox("Inventory SKU Auto-Prefix:", "Settings Form", CStr(ws.Range("B10").Value))
    If Trim$(newSkuPrefix) <> "" Then ws.Range("B10").Value = Trim$(newSkuPrefix)
    newUser = InputBox("Admin Username:", "Settings Form", CStr(ws.Range("B12").Value))
    If Trim$(newUser) <> "" Then ws.Range("B12").Value = Trim$(newUser)
    RecordAuditEvent GetSettingValue("Admin Username", "admin"), "Update Settings", "Success", "Updated via form"
    MsgBox "Settings updated. (Business Name, Location, Currency, Phone & System Title update automatically from Business Profile.)", vbInformation, "Settings Form"
End Sub

Public Sub CheckLowStockAlerts()
    Dim ws As Worksheet
    Dim lastRow As Long
    Dim r As Long
    Dim alerts As String
    Dim countAlerts As Long

    Set ws = ThisWorkbook.Worksheets("Inventory")
    lastRow = ws.Cells(ws.Rows.Count, 2).End(xlUp).Row
    countAlerts = 0

    For r = 5 To lastRow
        If ws.Cells(r, 12).Value = "Low Stock" Or ws.Cells(r, 12).Value = "Out of Stock" Then
            countAlerts = countAlerts + 1
            alerts = alerts & "• " & ws.Cells(r, 2).Value & " (" & ws.Cells(r, 6).Value & " " & ws.Cells(r, 5).Value & ") — " & ws.Cells(r, 12).Value & vbCrLf
        End If
    Next r

    If countAlerts = 0 Then
        MsgBox "All grain and produce items are adequately stocked.", vbInformation, "Stock Check"
    Else
        MsgBox countAlerts & " item(s) need restocking:" & vbCrLf & vbCrLf & alerts, vbExclamation, "Low Stock Alert"
    End If
End Sub

Public Sub ExportDashboardToPDF()
    Dim ws As Worksheet
    Dim outPath As String
    Set ws = ThisWorkbook.Worksheets("Dashboard")
    outPath = ThisWorkbook.Path & Application.PathSeparator & _
              "Dashboard-" & Format$(Date, "yyyymmdd") & ".pdf"
    ws.ExportAsFixedFormat Type:=xlTypePDF, Filename:=outPath, Quality:=xlQualityStandard, _
                           IncludeDocProperties:=True, OpenAfterPublish:=True
    RecordAuditEvent GetSettingValue("Admin Username", "admin"), "Export PDF", "Success", outPath
End Sub

${buildFormBuilderSub(opts)}

${buildAdminAndDataEntryFormsVBA(opts)}
`);
}

export const THISWORKBOOK_SNIPPET = `' Paste into ThisWorkbook module (Alt + F11 -> double-click ThisWorkbook)
Option Explicit

Private Sub Workbook_Open()
    ' Hide every sheet except Login (xlSheetVeryHidden prevents right-click Unhide)
    HideProtectedSheets
    ' Automatically open the branded Sign-In window when the workbook opens
    On Error Resume Next
    SignInFromSheet
    On Error GoTo 0
End Sub

Private Sub Workbook_SheetActivate(ByVal Sh As Object)
    ' Extra guard: block switching to any other sheet until Login!B21 starts with "Signed in"
    On Error Resume Next
    If Sh.Name <> "Login" Then
        If Left$(CStr(ThisWorkbook.Worksheets("Login").Range("B21").Value), 9) <> "Signed in" Then
            Application.EnableEvents = False
            ThisWorkbook.Worksheets("Login").Activate
            Application.EnableEvents = True
            MsgBox "Please sign in first to access '" & Sh.Name & "'.", _
                   vbExclamation, "Access Restricted"
        End If
    End If
    On Error GoTo 0
End Sub

Private Sub Workbook_SheetChange(ByVal Sh As Object, ByVal Target As Range)
    ' Automatically readjust linked formulas & Dashboard totals on any cell edit
    HandleWorkbookSheetChange Sh, Target
End Sub

Private Sub Workbook_BeforeClose(Cancel As Boolean)
    ' Always re-lock all sheets before saving/closing so next open starts locked
    HideProtectedSheets
End Sub

' Assign these macros to the buttons on the Login sheet (right-click -> Assign Macro):
'   - SIGN IN (H9:J10)            -> SignInFromSheet
'   - Change Password (H12)       -> ChangeWorkbookPassword
'   - Manage Users (Admin) (J12)  -> ManageUsersFromLogin
'   - Lock / Sign Out (H14)       -> LockAndReturnToLogin
'   - Rebuild All Forms (J14)     -> BuildAllWorkbookForms
'   - EXIT WORKBOOK (J16)         -> ExitWorkbook`;

export const FRM_SIGNIN_SNIPPET = `' 1-CLICK AUTOMATIC BUILDER (Recommended — builds ALL forms at once):
'   1. Import the downloaded .bas file (Alt + F11 -> File -> Import File...)
'   2. One-time Excel setting: File -> Options -> Trust Center -> Trust Center
'      Settings -> Macro Settings -> check "Trust access to the VBA project object model"
'   3. Press Alt + F8, select BuildAllWorkbookForms, and click Run!
'   4. Save As Excel Macro-Enabled Workbook (*.xlsm).
'
' Forms built automatically (Dark Forest Green #14532D + Gold #D4A017):
'   - frmSignIn       : Sign In, Show Password, Change Password, Manage Users (Admin), Exit, 3-attempt lock
'   - frmUserManager  : Admin console to Add/Save Users, Assign Roles, Reset Passwords, Activate/Deactivate & Remove
'   - frmSalesEntry   : Customer & Inventory autofill + live Subtotal/Tax/Total preview
'   - frmPurchaseEntry: SKU autofill (Name, Unit, Stock, Cost) + live Inventory sync
'   - frmExpenseEntry : Operating expense & vendor bill entry
'   - frmInventoryEntry: SKU entry + live Stock Value & Gross Margin % preview
'   - frmCustomerEntry: Customer profile linked to Sales, Credit & Unpaid Invoices
'   - frmStaffEntry   : Team & Payroll entry with Monthly Pay normalization preview
'   - frmPosEntry     : POS & EFRIS counter entry with live 18% VAT extraction
'   - frmAccountEntry : Till, MTN MoMo, Airtel Money & Bank ledger entry
'   - frmCreditEntry  : Credit & Debtors entry with Customer phone autofill & auto aging status`;

export function getBrandedSignInBuilderModule(opts: VBAMacroOptions): string {
  return toVBASafeAscii(`Attribute VB_Name = "modSignInFormBuilder"
Option Explicit

' =============================================================================
'  ${opts.businessName} - Branded Login UserForm Designer (.bas)
'  Location: ${opts.location}
'
'  HOW TO USE (builds frmSignIn automatically in 1 second):
'    1. Open your workbook in Microsoft Excel (Windows desktop).
'    2. Enable one-time setting: File -> Options -> Trust Center ->
'       Trust Center Settings -> Macro Settings ->
'       check "Trust access to the VBA project object model" -> OK.
'    3. Press Alt + F11 -> File -> Import File... -> pick this .bas file.
'    4. Close VBA Editor, press Alt + F8, choose "BuildBrandedSignInForm"
'       and click Run.
'    5. Run "ShowBrandedSignIn" to open and test your new Sign-In form!
'    6. Save workbook as Excel Macro-Enabled Workbook (*.xlsm).
' =============================================================================

${buildFormBuilderSub(opts)}
`);
}

function triggerBASDownload(content: string, filename: string): string {
  const asciiContent = toVBASafeAscii(content);
  const crlfContent = asciiContent.replace(/\r?\n/g, '\r\n');
  const blob = new Blob([crlfContent], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.type = 'application/octet-stream';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}

export function downloadVBAMacroModule(opts: VBAMacroOptions): string {
  const slug = opts.businessName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return triggerBASDownload(getVBACodeBundle(opts), `${slug || 'grain-retail'}-macros.bas`);
}

export function downloadFormBuilderBAS(opts: VBAMacroOptions): string {
  const slug = opts.businessName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return triggerBASDownload(
    getBrandedSignInBuilderModule(opts),
    `${slug || 'grain-retail'}-signin-form-builder.bas`
  );
}
