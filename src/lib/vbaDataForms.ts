import type { VBAMacroOptions } from './vbaMacros';

/**
 * Generates VBA code for:
 *  - Shared UserForm styling helpers (forest green #14532D + gold #D4A017 theme)
 *  - BuildAdminUserForm (frmUserManager: Add/Edit, Reset Password, Toggle Active/Inactive, Remove)
 *  - BuildAllSheetDataEntryForms (styled UserForms for all data-entry sheets with cross-sheet autofill)
 *  - BuildAllWorkbookForms (1-click builder for Login, Admin User Manager, and all Data Entry Forms)
 */
export function buildAdminAndDataEntryFormsVBA(opts: VBAMacroOptions): string {
  const safeName = opts.businessName.replace(/"/g, '""');
  const safeCurrency = opts.currency.replace(/"/g, '""');

  return `' =============================================================================
'  SHARED USERFORM STYLING HELPERS (Green #14532D & Gold #D4A017 Theme)
' =============================================================================
Private Function CreateFreshUserForm(ByVal vbProj As Object, ByVal formName As String, _
                                     ByVal captionTxt As String, ByVal wPts As Single, _
                                     ByVal hPts As Single) As Object
    Dim comp As Object
    Dim existing As Object
    For Each existing In vbProj.VBComponents
        If StrComp(existing.Name, formName, vbTextCompare) = 0 Then
            vbProj.VBComponents.Remove existing
            Exit For
        End If
    Next existing
    Set comp = vbProj.VBComponents.Add(3)
    comp.Name = formName
    With comp.Properties
        .Item("Caption") = captionTxt
        .Item("Width") = wPts
        .Item("Height") = hPts
        .Item("BackColor") = RGB(255, 255, 255)
        .Item("StartUpPosition") = 1
        .Item("ShowModal") = True
    End With
    Set CreateFreshUserForm = comp
End Function

Private Sub AddUFHeader(ByVal dsg As Object, ByVal wPts As Single, _
                        ByVal titleTxt As String, ByVal subTxt As String)
    Dim c As Object
    Set c = dsg.Controls.Add("Forms.Label.1", "lblHdrBg", True)
    c.Caption = "": c.Left = 0: c.Top = 0: c.Width = wPts + 6: c.Height = 46
    c.BackColor = RGB(20, 83, 45): c.BackStyle = 1: c.BorderStyle = 0

    Set c = dsg.Controls.Add("Forms.Label.1", "lblHdrTitle", True)
    c.Caption = titleTxt: c.Left = 14: c.Top = 7: c.Width = wPts - 28: c.Height = 20
    c.ForeColor = vbWhite: c.BackStyle = 0
    c.Font.Name = "Calibri": c.Font.Size = 13: c.Font.Bold = True

    Set c = dsg.Controls.Add("Forms.Label.1", "lblHdrSub", True)
    c.Caption = subTxt: c.Left = 14: c.Top = 27: c.Width = wPts - 28: c.Height = 14
    c.ForeColor = RGB(209, 250, 229): c.BackStyle = 0
    c.Font.Name = "Calibri": c.Font.Size = 8.5

    Set c = dsg.Controls.Add("Forms.Label.1", "lblGoldBar", True)
    c.Caption = "": c.Left = 0: c.Top = 46: c.Width = wPts + 6: c.Height = 4
    c.BackColor = RGB(212, 160, 23): c.BackStyle = 1: c.BorderStyle = 0
End Sub

Private Sub AddUFLabel(ByVal dsg As Object, ByVal nm As String, ByVal cap As String, _
                       ByVal x As Single, ByVal y As Single, ByVal w As Single, _
                       Optional ByVal h As Single = 14, Optional ByVal isBold As Boolean = False, _
                       Optional ByVal colorVal As Long = 986895)
    Dim c As Object
    Set c = dsg.Controls.Add("Forms.Label.1", nm, True)
    c.Caption = cap: c.Left = x: c.Top = y: c.Width = w: c.Height = h
    c.ForeColor = colorVal: c.BackStyle = 0: c.WordWrap = True
    c.Font.Name = "Calibri": c.Font.Size = 9: c.Font.Bold = isBold
End Sub

Private Sub AddUFText(ByVal dsg As Object, ByVal nm As String, _
                      ByVal x As Single, ByVal y As Single, ByVal w As Single, _
                      Optional ByVal h As Single = 21, Optional ByVal tabIdx As Integer = 0, _
                      Optional ByVal isPass As Boolean = False)
    Dim c As Object
    Set c = dsg.Controls.Add("Forms.TextBox.1", nm, True)
    c.Left = x: c.Top = y: c.Width = w: c.Height = h
    c.BackColor = vbWhite: c.ForeColor = RGB(15, 23, 42)
    c.SpecialEffect = 0: c.BorderStyle = 1: c.BorderColor = RGB(148, 163, 184)
    c.Font.Name = "Calibri": c.Font.Size = 9.5: c.TabIndex = tabIdx
    If isPass Then c.PasswordChar = "*"
End Sub

Private Sub AddUFCombo(ByVal dsg As Object, ByVal nm As String, _
                       ByVal x As Single, ByVal y As Single, ByVal w As Single, _
                       Optional ByVal h As Single = 21, Optional ByVal tabIdx As Integer = 0)
    Dim c As Object
    Set c = dsg.Controls.Add("Forms.ComboBox.1", nm, True)
    c.Left = x: c.Top = y: c.Width = w: c.Height = h
    c.BackColor = vbWhite: c.ForeColor = RGB(15, 23, 42)
    c.SpecialEffect = 0: c.BorderStyle = 1: c.BorderColor = RGB(148, 163, 184)
    c.Font.Name = "Calibri": c.Font.Size = 9.5: c.TabIndex = tabIdx
End Sub

Private Sub AddUFBtn(ByVal dsg As Object, ByVal nm As String, ByVal cap As String, _
                     ByVal x As Single, ByVal y As Single, ByVal w As Single, ByVal h As Single, _
                     ByVal bg As Long, ByVal fg As Long, _
                     Optional ByVal isDef As Boolean = False, Optional ByVal isCan As Boolean = False)
    Dim c As Object
    Set c = dsg.Controls.Add("Forms.CommandButton.1", nm, True)
    c.Caption = cap: c.Left = x: c.Top = y: c.Width = w: c.Height = h
    c.BackColor = bg: c.ForeColor = fg
    c.Font.Name = "Calibri": c.Font.Size = 9.5: c.Font.Bold = True
    c.Default = isDef: c.Cancel = isCan: c.TakeFocusOnClick = False
End Sub

' =============================================================================
'  1-CLICK MASTER BUILDER (Builds Login, Admin & All Data Entry UserForms)
' =============================================================================
Public Sub BuildAllWorkbookForms()
    Dim vbProj As Object, testCnt As Long
    On Error GoTo TrustErr
    Set vbProj = ThisWorkbook.VBProject
    testCnt = vbProj.VBComponents.Count
    On Error GoTo 0
    BuildBrandedSignInForm
    BuildAdminUserForm
    BuildAllSheetDataEntryForms
    MsgBox "All branded UserForms are built and ready!" & vbCrLf & vbCrLf & _
           "* frmSignIn (Login, Change Password, Manage Users, Exit)" & vbCrLf & _
           "* frmUserManager (Admin User & Password Control)" & vbCrLf & _
           "* Data Entry Forms for Sales, Stock Purchases, Expenses, Inventory, Customers, Team & Payroll, POS & EFRIS, Accounts & Till, and Credit & Debtors." & vbCrLf & vbCrLf & _
           "Save workbook as .xlsm to keep them permanently.", vbInformation, "${safeName} - Forms Ready"
    Exit Sub
TrustErr:
    MsgBox "Please enable 'Trust access to the VBA project object model' once:" & vbCrLf & _
           "File -> Options -> Trust Center -> Trust Center Settings -> Macro Settings.", _
           vbExclamation, "One-Time Excel Setting Needed"
End Sub

' =============================================================================
'  ADMIN USER MANAGER USERFORM (frmUserManager)
' =============================================================================
Public Sub BuildAdminUserForm()
    Dim vbProj As Object, uf As Object, d As Object, code As String
    On Error GoTo ErrH
    Set vbProj = ThisWorkbook.VBProject
    Set uf = CreateFreshUserForm(vbProj, "frmUserManager", "Admin User Management", 498, 412)
    Set d = uf.Designer

    AddUFHeader d, 492, "User Profiles & Access Control", "${safeName} - Administrator Console"
    AddUFLabel d, "lblList", "Existing User Profiles (click a row to edit, reset password, deactivate or remove):", 14, 58, 464, 14, True, RGB(20, 83, 45)

    Dim lst As Object
    Set lst = d.Controls.Add("Forms.ListBox.1", "lstUsers", True)
    lst.Left = 14: lst.Top = 74: lst.Width = 464: lst.Height = 112
    lst.ColumnCount = 4: lst.ColumnWidths = "95 pt;150 pt;85 pt;70 pt"
    lst.BorderStyle = 1: lst.BorderColor = RGB(148, 163, 184)
    lst.Font.Name = "Calibri": lst.Font.Size = 9.5

    AddUFLabel d, "l1", "Username", 14, 196, 145
    AddUFText d, "txtUser", 14, 211, 145, 21, 0
    AddUFLabel d, "l2", "Full Name", 170, 196, 175
    AddUFText d, "txtFullName", 170, 211, 175, 21, 1
    AddUFLabel d, "l3", "Role", 356, 196, 122
    AddUFCombo d, "cboRole", 356, 211, 122, 21, 2

    AddUFLabel d, "l4", "Status", 14, 238, 110
    AddUFCombo d, "cboStatus", 14, 253, 110, 21, 3
    AddUFLabel d, "l5", "Password (new / reset, min 6 chars)", 136, 238, 165
    AddUFText d, "txtPass", 136, 253, 165, 21, 4, True
    AddUFLabel d, "l6", "Notes", 312, 238, 166
    AddUFText d, "txtNotes", 312, 253, 166, 21, 5

    AddUFLabel d, "lblStatus", "Tip: Changing a user's Role automatically updates their sheet privilege formulas.", 14, 282, 464, 18, False, RGB(20, 83, 45)

    AddUFBtn d, "btnSave", "Add / Save User", 14, 308, 112, 28, RGB(22, 101, 52), vbWhite, True
    AddUFBtn d, "btnResetPass", "Reset Password", 132, 308, 108, 28, RGB(212, 160, 23), RGB(15, 23, 42)
    AddUFBtn d, "btnToggle", "Activate / Deact.", 246, 308, 114, 28, RGB(226, 232, 240), RGB(15, 23, 42)
    AddUFBtn d, "btnRemove", "Remove User", 366, 308, 112, 28, RGB(185, 28, 28), vbWhite

    AddUFBtn d, "btnClose", "Close", 366, 344, 112, 26, RGB(241, 245, 249), RGB(51, 65, 85), False, True
    AddUFLabel d, "lblFoot", "Admin actions are automatically recorded on the AuditLog sheet.", 14, 350, 340, 14, False, RGB(100, 116, 139)

    code = ""
    code = code & "Option Explicit" & vbCrLf & vbCrLf
    code = code & "Private Function UsersWS() As Worksheet" & vbCrLf
    code = code & "    Set UsersWS = ThisWorkbook.Worksheets(""Users"")" & vbCrLf
    code = code & "End Function" & vbCrLf & vbCrLf
    code = code & "Private Sub LoadUsers()" & vbCrLf
    code = code & "    Dim ws As Worksheet, r As Long, lastR As Long" & vbCrLf
    code = code & "    Set ws = UsersWS()" & vbCrLf
    code = code & "    lstUsers.Clear" & vbCrLf
    code = code & "    lastR = ws.Cells(ws.Rows.Count, 1).End(xlUp).Row" & vbCrLf
    code = code & "    For r = 5 To lastR" & vbCrLf
    code = code & "        If Trim$(CStr(ws.Cells(r, 1).Value)) <> """" Then" & vbCrLf
    code = code & "            lstUsers.AddItem CStr(ws.Cells(r, 1).Value)" & vbCrLf
    code = code & "            lstUsers.List(lstUsers.ListCount - 1, 1) = CStr(ws.Cells(r, 2).Value)" & vbCrLf
    code = code & "            lstUsers.List(lstUsers.ListCount - 1, 2) = CStr(ws.Cells(r, 3).Value)" & vbCrLf
    code = code & "            lstUsers.List(lstUsers.ListCount - 1, 3) = CStr(ws.Cells(r, 5).Value)" & vbCrLf
    code = code & "        End If" & vbCrLf
    code = code & "    Next r" & vbCrLf
    code = code & "End Sub" & vbCrLf & vbCrLf
    code = code & "Private Function FindUserRow(ByVal uname As String) As Long" & vbCrLf
    code = code & "    Dim ws As Worksheet, r As Long, lastR As Long" & vbCrLf
    code = code & "    Set ws = UsersWS(): lastR = ws.Cells(ws.Rows.Count, 1).End(xlUp).Row" & vbCrLf
    code = code & "    For r = 5 To lastR" & vbCrLf
    code = code & "        If StrComp(Trim$(CStr(ws.Cells(r, 1).Value)), Trim$(uname), vbTextCompare) = 0 Then FindUserRow = r: Exit Function" & vbCrLf
    code = code & "    Next r" & vbCrLf
    code = code & "End Function" & vbCrLf & vbCrLf
    code = code & "Private Function CountActiveAdmins(Optional ByVal excludeRow As Long = 0) As Long" & vbCrLf
    code = code & "    Dim ws As Worksheet, r As Long, lastR As Long, cnt As Long" & vbCrLf
    code = code & "    Set ws = UsersWS(): lastR = ws.Cells(ws.Rows.Count, 1).End(xlUp).Row" & vbCrLf
    code = code & "    For r = 5 To lastR" & vbCrLf
    code = code & "        If r <> excludeRow And LCase$(Trim$(CStr(ws.Cells(r, 3).Value))) = ""admin"" And LCase$(Trim$(CStr(ws.Cells(r, 5).Value))) = ""active"" Then cnt = cnt + 1" & vbCrLf
    code = code & "    Next r" & vbCrLf
    code = code & "    CountActiveAdmins = cnt" & vbCrLf
    code = code & "End Function" & vbCrLf & vbCrLf
    code = code & "Private Sub WritePrivilegeFormulas(ByVal ws As Worksheet, ByVal r As Long)" & vbCrLf
    code = code & "    ws.Cells(r, 6).Formula = ""=IF($C"" & r & ""="""""""","""""""",""""Yes"""")""" & vbCrLf
    code = code & "    ws.Cells(r, 7).Formula = ""=IF($C"" & r & ""="""""""","""""""",IF(OR($C"" & r & ""=""""Admin"""",$C"" & r & ""=""""Manager"""",$C"" & r & ""=""""Cashier""""),""""Yes"""",""""View""""))""" & vbCrLf
    code = code & "    ws.Cells(r, 8).Formula = ""=IF($C"" & r & ""="""""""","""""""",IF(OR($C"" & r & ""=""""Admin"""",$C"" & r & ""=""""Manager""""),""""Yes"""",IF($C"" & r & ""=""""Accountant"""",""""View"""",""""No"""")))""" & vbCrLf
    code = code & "    ws.Cells(r, 9).Formula = ""=IF($C"" & r & ""="""""""","""""""",IF(OR($C"" & r & ""=""""Admin"""",$C"" & r & ""=""""Manager"""",$C"" & r & ""=""""Accountant""""),""""Yes"""",""""No""""))""" & vbCrLf
    code = code & "    ws.Cells(r, 10).Formula = ""=IF($C"" & r & ""="""""""","""""""",IF(OR($C"" & r & ""=""""Admin"""",$C"" & r & ""=""""Manager"""",$C"" & r & ""=""""Cashier"""",$C"" & r & ""=""""Accountant""""),""""Yes"""",""""View""""))""" & vbCrLf
    code = code & "    ws.Cells(r, 11).Formula = ""=IF($C"" & r & ""="""""""","""""""",IF(OR($C"" & r & ""=""""Admin"""",$C"" & r & ""=""""Manager"""",$C"" & r & ""=""""Accountant""""),""""Yes"""",""""No""""))""" & vbCrLf
    code = code & "    ws.Cells(r, 12).Formula = ""=IF($C"" & r & ""="""""""","""""""",IF($C"" & r & ""=""""Admin"""",""""Yes"""",""""No""""))""" & vbCrLf
    code = code & "End Sub" & vbCrLf & vbCrLf
    code = code & "Private Sub UserForm_Initialize()" & vbCrLf
    code = code & "    cboRole.List = Array(""Admin"", ""Manager"", ""Cashier"", ""Accountant"", ""Viewer"")" & vbCrLf
    code = code & "    cboRole.Value = ""Cashier""" & vbCrLf
    code = code & "    cboStatus.List = Array(""Active"", ""Inactive"")" & vbCrLf
    code = code & "    cboStatus.Value = ""Active""" & vbCrLf
    code = code & "    LoadUsers" & vbCrLf
    code = code & "End Sub" & vbCrLf & vbCrLf
    code = code & "Private Sub lstUsers_Click()" & vbCrLf
    code = code & "    If lstUsers.ListIndex < 0 Then Exit Sub" & vbCrLf
    code = code & "    Dim r As Long, ws As Worksheet" & vbCrLf
    code = code & "    Set ws = UsersWS()" & vbCrLf
    code = code & "    r = FindUserRow(lstUsers.List(lstUsers.ListIndex, 0))" & vbCrLf
    code = code & "    If r = 0 Then Exit Sub" & vbCrLf
    code = code & "    txtUser.Value = CStr(ws.Cells(r, 1).Value)" & vbCrLf
    code = code & "    txtFullName.Value = CStr(ws.Cells(r, 2).Value)" & vbCrLf
    code = code & "    cboRole.Value = CStr(ws.Cells(r, 3).Value)" & vbCrLf
    code = code & "    cboStatus.Value = CStr(ws.Cells(r, 5).Value)" & vbCrLf
    code = code & "    txtNotes.Value = CStr(ws.Cells(r, 14).Value)" & vbCrLf
    code = code & "    txtPass.Value = """"" & vbCrLf
    code = code & "    lblStatus.Caption = ""Selected: "" & txtUser.Value & "" ("" & cboRole.Value & "", "" & cboStatus.Value & "")""" & vbCrLf
    code = code & "End Sub" & vbCrLf & vbCrLf
    code = code & "Private Sub btnSave_Click()" & vbCrLf
    code = code & "    Dim ws As Worksheet, r As Long, isNew As Boolean, u As String" & vbCrLf
    code = code & "    u = Trim$(txtUser.Value)" & vbCrLf
    code = code & "    If u = """" Or Trim$(txtFullName.Value) = """" Then lblStatus.Caption = ""Enter both Username and Full Name."": Exit Sub" & vbCrLf
    code = code & "    Set ws = UsersWS(): r = FindUserRow(u)" & vbCrLf
    code = code & "    If r = 0 Then" & vbCrLf
    code = code & "        If Len(txtPass.Value) < 6 Then lblStatus.Caption = ""New users need a password of at least 6 characters."": Exit Sub" & vbCrLf
    code = code & "        r = FindNextDataRow(ws, 1, 5)" & vbCrLf
    code = code & "        isNew = True" & vbCrLf
    code = code & "    End If" & vbCrLf
    code = code & "    If Not isNew And LCase$(Trim$(CStr(ws.Cells(r, 3).Value))) = ""admin"" And LCase$(cboRole.Value) <> ""admin"" And CountActiveAdmins(r) = 0 Then" & vbCrLf
    code = code & "        lblStatus.Caption = ""Cannot demote the last active Admin."": Exit Sub" & vbCrLf
    code = code & "    End If" & vbCrLf
    code = code & "    ws.Cells(r, 1).Value = u" & vbCrLf
    code = code & "    ws.Cells(r, 2).Value = Trim$(txtFullName.Value)" & vbCrLf
    code = code & "    ws.Cells(r, 3).Value = cboRole.Value" & vbCrLf
    code = code & "    If txtPass.Value <> """" Then ws.Cells(r, 4).Value = txtPass.Value" & vbCrLf
    code = code & "    ws.Cells(r, 5).Value = cboStatus.Value" & vbCrLf
    code = code & "    ws.Cells(r, 14).Value = Trim$(txtNotes.Value)" & vbCrLf
    code = code & "    WritePrivilegeFormulas ws, r" & vbCrLf
    code = code & "    ApplyRowLinkFormulas ws, r" & vbCrLf
    code = code & "    RecordAuditEvent gCurrentUser, IIf(isNew, ""Admin Add User"", ""Admin Update User""), ""Success"", u & "" ("" & cboRole.Value & "")""" & vbCrLf
    code = code & "    lblStatus.Caption = ""Saved user '"" & u & ""' ("" & cboRole.Value & "").""" & vbCrLf
    code = code & "    txtPass.Value = """": LoadUsers" & vbCrLf
    code = code & "End Sub" & vbCrLf & vbCrLf
    code = code & "Private Sub btnResetPass_Click()" & vbCrLf
    code = code & "    Dim ws As Worksheet, r As Long, u As String" & vbCrLf
    code = code & "    u = Trim$(txtUser.Value)" & vbCrLf
    code = code & "    If u = """" Then lblStatus.Caption = ""Select a user first."": Exit Sub" & vbCrLf
    code = code & "    r = FindUserRow(u): If r = 0 Then lblStatus.Caption = ""User not found."": Exit Sub" & vbCrLf
    code = code & "    Dim np As String: np = txtPass.Value" & vbCrLf
    code = code & "    If Len(np) < 6 Then np = InputBox(""Enter new password for "" & u & "" (min 6 chars):"", ""Reset Password"")" & vbCrLf
    code = code & "    If Len(np) < 6 Then lblStatus.Caption = ""Password must be at least 6 characters."": Exit Sub" & vbCrLf
    code = code & "    Set ws = UsersWS(): ws.Cells(r, 4).Value = np" & vbCrLf
    code = code & "    RecordAuditEvent gCurrentUser, ""Admin Reset Password"", ""Success"", u" & vbCrLf
    code = code & "    lblStatus.Caption = ""Password reset for '"" & u & ""'."": txtPass.Value = """"" & vbCrLf
    code = code & "End Sub" & vbCrLf & vbCrLf
    code = code & "Private Sub btnToggle_Click()" & vbCrLf
    code = code & "    Dim ws As Worksheet, r As Long, curSt As String, nextSt As String, u As String" & vbCrLf
    code = code & "    u = Trim$(txtUser.Value): If u = """" Then lblStatus.Caption = ""Select a user first."": Exit Sub" & vbCrLf
    code = code & "    Set ws = UsersWS(): r = FindUserRow(u): If r = 0 Then Exit Sub" & vbCrLf
    code = code & "    curSt = CStr(ws.Cells(r, 5).Value)" & vbCrLf
    code = code & "    nextSt = IIf(LCase$(curSt) = ""active"", ""Inactive"", ""Active"")" & vbCrLf
    code = code & "    If nextSt = ""Inactive"" And LCase$(Trim$(CStr(ws.Cells(r, 3).Value))) = ""admin"" And CountActiveAdmins(r) = 0 Then" & vbCrLf
    code = code & "        lblStatus.Caption = ""Cannot deactivate the last active Admin."": Exit Sub" & vbCrLf
    code = code & "    End If" & vbCrLf
    code = code & "    ws.Cells(r, 5).Value = nextSt: cboStatus.Value = nextSt" & vbCrLf
    code = code & "    RecordAuditEvent gCurrentUser, ""Admin Status Change"", ""Success"", u & "" -> "" & nextSt" & vbCrLf
    code = code & "    lblStatus.Caption = ""User '"" & u & ""' is now "" & nextSt & ""."": LoadUsers" & vbCrLf
    code = code & "End Sub" & vbCrLf & vbCrLf
    code = code & "Private Sub btnRemove_Click()" & vbCrLf
    code = code & "    Dim ws As Worksheet, r As Long, u As String" & vbCrLf
    code = code & "    u = Trim$(txtUser.Value): If u = """" Then lblStatus.Caption = ""Select a user first."": Exit Sub" & vbCrLf
    code = code & "    Set ws = UsersWS(): r = FindUserRow(u): If r = 0 Then Exit Sub" & vbCrLf
    code = code & "    If LCase$(Trim$(CStr(ws.Cells(r, 3).Value))) = ""admin"" And CountActiveAdmins(r) = 0 Then" & vbCrLf
    code = code & "        lblStatus.Caption = ""Cannot remove the last active Admin."": Exit Sub" & vbCrLf
    code = code & "    End If" & vbCrLf
    code = code & "    If MsgBox(""Permanently remove user profile '"" & u & ""'?"", vbYesNo + vbExclamation, ""Confirm Remove"") <> vbYes Then Exit Sub" & vbCrLf
    code = code & "    ws.Rows(r).Delete" & vbCrLf
    code = code & "    RecordAuditEvent gCurrentUser, ""Admin Remove User"", ""Success"", u" & vbCrLf
    code = code & "    txtUser.Value = """": txtFullName.Value = """": txtPass.Value = """": txtNotes.Value = """"" & vbCrLf
    code = code & "    lblStatus.Caption = ""Removed user '"" & u & ""'."": LoadUsers" & vbCrLf
    code = code & "End Sub" & vbCrLf & vbCrLf
    code = code & "Private Sub btnClose_Click()" & vbCrLf
    code = code & "    Unload Me" & vbCrLf
    code = code & "End Sub" & vbCrLf
    uf.CodeModule.AddFromString code
    Exit Sub
ErrH:
    MsgBox "Could not build frmUserManager: " & Err.Description, vbExclamation, "Form Builder"
End Sub

' =============================================================================
'  STYLED DATA ENTRY FORMS FOR ALL SHEETS (Auto-Fill + Live Calculations)
' =============================================================================
Public Sub BuildAllSheetDataEntryForms()
    Dim vbProj As Object
    On Error GoTo ErrH
    Set vbProj = ThisWorkbook.VBProject
    BuildSalesEntryUF vbProj
    BuildPurchaseEntryUF vbProj
    BuildExpenseEntryUF vbProj
    BuildInventoryEntryUF vbProj
    BuildCustomerEntryUF vbProj
    BuildStaffEntryUF vbProj
    BuildPosEntryUF vbProj
    BuildAccountEntryUF vbProj
    BuildCreditEntryUF vbProj
    Exit Sub
ErrH:
    MsgBox "Error building data entry forms: " & Err.Description, vbExclamation, "Form Builder"
End Sub

Private Sub BuildSalesEntryUF(ByVal vbProj As Object)
    Dim uf As Object, d As Object, c As String
    Set uf = CreateFreshUserForm(vbProj, "frmSalesEntry", "Sales & Invoice Data Entry", 420, 356)
    Set d = uf.Designer
    AddUFHeader d, 414, "Sales & Invoice Entry", "Select Customer & Item to auto-fill price & phone"
    AddUFLabel d, "l1", "Invoice No.", 14, 58, 120: AddUFText d, "txtInv", 14, 73, 120, 21, 0
    AddUFLabel d, "l2", "Date", 144, 58, 100: AddUFText d, "txtDate", 144, 73, 100, 21, 1
    AddUFLabel d, "l3", "Customer (Auto-Phone)", 254, 58, 146: AddUFCombo d, "cboCust", 254, 73, 146, 21, 2
    AddUFLabel d, "l4", "Item / Service (stocked items dropdown or type)", 14, 100, 386: AddUFCombo d, "cboItem", 14, 115, 386, 21, 3
    AddUFLabel d, "l5", "Quantity", 14, 142, 90: AddUFText d, "txtQty", 14, 157, 90, 21, 4
    AddUFLabel d, "l6", "Unit Price (Auto Inv.)", 114, 142, 130: AddUFText d, "txtPrice", 114, 157, 130, 21, 5
    AddUFLabel d, "l7", "Tax / VAT %", 254, 142, 146: AddUFText d, "txtTax", 254, 157, 146, 21, 6
    AddUFLabel d, "l8", "Payment Method", 14, 184, 190: AddUFCombo d, "cboPay", 14, 199, 190, 21, 7
    AddUFLabel d, "l9", "Payment Status", 214, 184, 186: AddUFCombo d, "cboStatus", 214, 199, 186, 21, 8
    AddUFLabel d, "l10", "Notes", 14, 226, 386: AddUFText d, "txtNotes", 14, 241, 386, 21, 9
    AddUFLabel d, "lblCalc", "Live Total: ${safeCurrency} 0", 14, 269, 386, 16, True, RGB(20, 83, 45)
    AddUFBtn d, "btnSave", "Save Invoice", 14, 290, 186, 28, RGB(22, 101, 52), vbWhite, True
    AddUFBtn d, "btnCancel", "Cancel", 214, 290, 186, 28, RGB(226, 232, 240), RGB(15, 23, 42), False, True

    c = ""
    c = c & "Option Explicit" & vbCrLf
    c = c & "Private Sub UpdatePreview()" & vbCrLf
    c = c & "    Dim subTot As Double, tx As Double" & vbCrLf
    c = c & "    subTot = Val(txtQty.Value) * Val(txtPrice.Value)" & vbCrLf
    c = c & "    tx = subTot * (Val(txtTax.Value) / 100)" & vbCrLf
    c = c & "    lblCalc.Caption = ""Subtotal: ${safeCurrency} "" & Format$(subTot, ""#,##0"") & ""   |   Tax: "" & Format$(tx, ""#,##0"") & ""   |   TOTAL: ${safeCurrency} "" & Format$(subTot + tx, ""#,##0"")" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub UserForm_Initialize()" & vbCrLf
    c = c & "    Dim ws As Worksheet, r As Long, nm As String, lastR As Long" & vbCrLf
    c = c & "    Set ws = ThisWorkbook.Worksheets(""Sales"")" & vbCrLf
    c = c & "    r = FindNextDataRow(ws, 1, 5)" & vbCrLf
    c = c & "    txtInv.Value = GetSettingValue(""Receipt Prefix"", ""RCP-"") & CStr(1001 + (r - 5))" & vbCrLf
    c = c & "    txtDate.Value = Format$(Date, ""yyyy-mm-dd"")" & vbCrLf
    c = c & "    txtQty.Value = ""1"": txtPrice.Value = ""0"": txtTax.Value = ""0""" & vbCrLf
    c = c & "    cboPay.List = Array(""Mobile Money"", ""Cash"", ""Bank Transfer"", ""Card"", ""Check"")" & vbCrLf
    c = c & "    cboPay.Value = ""Mobile Money""" & vbCrLf
    c = c & "    cboStatus.List = Array(""Paid"", ""Pending"", ""Overdue"")" & vbCrLf
    c = c & "    cboStatus.Value = ""Paid""" & vbCrLf
    c = c & "    On Error Resume Next" & vbCrLf
    c = c & "    cboCust.AddItem ""Walk-in Customer""" & vbCrLf
    c = c & "    Set ws = ThisWorkbook.Worksheets(""Customers"")" & vbCrLf
    c = c & "    lastR = Application.WorksheetFunction.Max(ws.Cells(ws.Rows.Count, 2).End(xlUp).Row, ws.Cells(ws.Rows.Count, 3).End(xlUp).Row)" & vbCrLf
    c = c & "    For r = 5 To lastR" & vbCrLf
    c = c & "        nm = Trim$(CStr(ws.Cells(r, 3).Value))" & vbCrLf
    c = c & "        If nm = """" Then nm = Trim$(CStr(ws.Cells(r, 2).Value))" & vbCrLf
    c = c & "        If nm <> """" Then cboCust.AddItem nm" & vbCrLf
    c = c & "    Next r" & vbCrLf
    c = c & "    Set ws = ThisWorkbook.Worksheets(""Inventory"")" & vbCrLf
    c = c & "    lastR = SafeSheetEnd(""Inventory"", 2, 5)" & vbCrLf
    c = c & "    For r = 5 To lastR" & vbCrLf
    c = c & "        If Trim$(CStr(ws.Cells(r, 2).Value)) <> """" And Val(ws.Cells(r, 6).Value) > 0 Then cboItem.AddItem CStr(ws.Cells(r, 2).Value)" & vbCrLf
    c = c & "    Next r" & vbCrLf
    c = c & "    On Error GoTo 0" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub cboCust_Change()" & vbCrLf
    c = c & "    Dim ws As Worksheet, r As Long, lastR As Long, ph As String" & vbCrLf
    c = c & "    ph = """"" & vbCrLf
    c = c & "    On Error Resume Next" & vbCrLf
    c = c & "    Set ws = ThisWorkbook.Worksheets(""Customers"")" & vbCrLf
    c = c & "    lastR = Application.WorksheetFunction.Max(ws.Cells(ws.Rows.Count, 2).End(xlUp).Row, ws.Cells(ws.Rows.Count, 3).End(xlUp).Row)" & vbCrLf
    c = c & "    For r = 5 To lastR" & vbCrLf
    c = c & "        If StrComp(Trim$(CStr(ws.Cells(r, 3).Value)), Trim$(cboCust.Value), vbTextCompare) = 0 Or StrComp(Trim$(CStr(ws.Cells(r, 2).Value)), Trim$(cboCust.Value), vbTextCompare) = 0 Then" & vbCrLf
    c = c & "            ph = Trim$(CStr(ws.Cells(r, 5).Value)): Exit For" & vbCrLf
    c = c & "        End If" & vbCrLf
    c = c & "    Next r" & vbCrLf
    c = c & "    On Error GoTo 0" & vbCrLf
    c = c & "    If ph <> """" Then l3.Caption = ""Customer ("" & ph & "")"" Else l3.Caption = ""Customer (Auto-Phone)""" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub cboItem_Change()" & vbCrLf
    c = c & "    Dim ws As Worksheet, r As Long, lastR As Long" & vbCrLf
    c = c & "    On Error Resume Next" & vbCrLf
    c = c & "    Set ws = ThisWorkbook.Worksheets(""Inventory"")" & vbCrLf
    c = c & "    lastR = SafeSheetEnd(""Inventory"", 2, 5)" & vbCrLf
    c = c & "    For r = 5 To lastR" & vbCrLf
    c = c & "        If StrComp(Trim$(CStr(ws.Cells(r, 2).Value)), Trim$(cboItem.Value), vbTextCompare) = 0 Or StrComp(Trim$(CStr(ws.Cells(r, 1).Value)), Trim$(cboItem.Value), vbTextCompare) = 0 Then" & vbCrLf
    c = c & "            txtPrice.Value = CStr(Val(ws.Cells(r, 9).Value))" & vbCrLf
    c = c & "            Exit For" & vbCrLf
    c = c & "        End If" & vbCrLf
    c = c & "    Next r" & vbCrLf
    c = c & "    On Error GoTo 0" & vbCrLf
    c = c & "    UpdatePreview" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub txtQty_Change()" & vbCrLf
    c = c & "    UpdatePreview" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub txtPrice_Change()" & vbCrLf
    c = c & "    UpdatePreview" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub txtTax_Change()" & vbCrLf
    c = c & "    UpdatePreview" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub btnSave_Click()" & vbCrLf
    c = c & "    If Trim$(txtInv.Value) = """" Or Trim$(cboCust.Value) = """" Or Trim$(cboItem.Value) = """" Then" & vbCrLf
    c = c & "        MsgBox ""Fill Invoice No., Customer, and Item."", vbExclamation" & vbCrLf
    c = c & "        Exit Sub" & vbCrLf
    c = c & "    End If" & vbCrLf
    c = c & "    Dim ws As Worksheet, nr As Long" & vbCrLf
    c = c & "    Set ws = ThisWorkbook.Worksheets(""Sales"")" & vbCrLf
    c = c & "    nr = EnsureWritableRow(ws, FindNextDataRow(ws, 1, 5))" & vbCrLf
    c = c & "    ws.Cells(nr, 1).Value = Trim$(txtInv.Value)" & vbCrLf
    c = c & "    ws.Cells(nr, 2).Value = Trim$(txtDate.Value)" & vbCrLf
    c = c & "    ws.Cells(nr, 3).Value = Trim$(cboCust.Value)" & vbCrLf
    c = c & "    ws.Cells(nr, 4).Value = Trim$(cboItem.Value)" & vbCrLf
    c = c & "    ws.Cells(nr, 5).Value = Val(txtQty.Value)" & vbCrLf
    c = c & "    ws.Cells(nr, 7).Value = Val(txtTax.Value)" & vbCrLf
    c = c & "    ws.Cells(nr, 11).Value = cboPay.Value" & vbCrLf
    c = c & "    ws.Cells(nr, 12).Value = cboStatus.Value" & vbCrLf
    c = c & "    ws.Cells(nr, 13).Value = Trim$(txtNotes.Value)" & vbCrLf
    c = c & "    ApplyRowLinkFormulas ws, nr" & vbCrLf
    c = c & "    If Trim$(txtPrice.Value) <> """" And Val(txtPrice.Value) > 0 Then" & vbCrLf
    c = c & "        Dim invWs As Worksheet, invLast As Long, ir As Long, invHit As Boolean, invSell As Double" & vbCrLf
    c = c & "        invHit = False: invSell = 0" & vbCrLf
    c = c & "        Set invWs = ThisWorkbook.Worksheets(""Inventory"")" & vbCrLf
    c = c & "        invLast = SafeSheetEnd(""Inventory"", 2, 5)" & vbCrLf
    c = c & "        For ir = 5 To invLast" & vbCrLf
    c = c & "            If StrComp(Trim$(CStr(invWs.Cells(ir, 2).Value)), Trim$(cboItem.Value), vbTextCompare) = 0 Or StrComp(Trim$(CStr(invWs.Cells(ir, 1).Value)), Trim$(cboItem.Value), vbTextCompare) = 0 Then" & vbCrLf
    c = c & "                invHit = True: invSell = Val(invWs.Cells(ir, 9).Value): Exit For" & vbCrLf
    c = c & "            End If" & vbCrLf
    c = c & "        Next ir" & vbCrLf
    c = c & "        If Not invHit Or Abs(Val(txtPrice.Value) - invSell) > 0.001 Then ws.Cells(nr, 6).Value = Val(txtPrice.Value)" & vbCrLf
    c = c & "    End If" & vbCrLf
    c = c & "    ws.Activate" & vbCrLf
    c = c & "    ws.Cells(nr, 1).Select" & vbCrLf
    c = c & "    RecordAuditEvent gCurrentUser, ""Add Sale"", ""Success"", txtInv.Value" & vbCrLf
    c = c & "    Unload Me" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub btnCancel_Click()" & vbCrLf
    c = c & "    Unload Me" & vbCrLf
    c = c & "End Sub" & vbCrLf
    uf.CodeModule.AddFromString c
End Sub

Private Sub BuildPurchaseEntryUF(ByVal vbProj As Object)
    Dim uf As Object, d As Object, c As String
    Set uf = CreateFreshUserForm(vbProj, "frmPurchaseEntry", "Stock Purchase Data Entry", 420, 340)
    Set d = uf.Designer
    AddUFHeader d, 414, "Stock Purchase Entry", "Pick a SKU to auto-fill Product, Unit, Stock & Unit Cost"
    AddUFLabel d, "l1", "PO No.", 14, 58, 120: AddUFText d, "txtPO", 14, 73, 120, 21, 0
    AddUFLabel d, "l2", "Date", 144, 58, 100: AddUFText d, "txtDate", 144, 73, 100, 21, 1
    AddUFLabel d, "l3", "SKU (from Inventory)", 254, 58, 146: AddUFCombo d, "cboSKU", 254, 73, 146, 21, 2
    AddUFLabel d, "lblSkuInfo", "SKU Info: select a SKU above", 14, 98, 386, 15, True, RGB(20, 83, 45)
    AddUFLabel d, "l4", "Supplier / Farm Source", 14, 118, 386: AddUFCombo d, "cboSup", 14, 133, 386, 21, 3
    AddUFLabel d, "l5", "Qty Purchased", 14, 160, 120: AddUFText d, "txtQty", 14, 175, 120, 21, 4
    AddUFLabel d, "l6", "Unit Cost (${safeCurrency})", 144, 160, 126: AddUFText d, "txtCost", 144, 175, 126, 21, 5
    AddUFLabel d, "l7", "Status", 280, 160, 120: AddUFCombo d, "cboStatus", 280, 175, 120, 21, 6
    AddUFLabel d, "l8", "Payment Method", 14, 202, 186: AddUFCombo d, "cboPay", 14, 217, 186, 21, 7
    AddUFLabel d, "l9", "Notes", 210, 202, 190: AddUFText d, "txtNotes", 210, 217, 190, 21, 8
    AddUFLabel d, "lblCalc", "Total Cost: ${safeCurrency} 0", 14, 248, 386, 16, True, RGB(20, 83, 45)
    AddUFBtn d, "btnSave", "Save & Sync Stock", 14, 272, 186, 28, RGB(22, 101, 52), vbWhite, True
    AddUFBtn d, "btnCancel", "Cancel", 214, 272, 186, 28, RGB(226, 232, 240), RGB(15, 23, 42), False, True

    c = ""
    c = c & "Option Explicit" & vbCrLf
    c = c & "Private Sub UpdatePreview()" & vbCrLf
    c = c & "    lblCalc.Caption = ""Total Cost: ${safeCurrency} "" & Format$(Val(txtQty.Value) * Val(txtCost.Value), ""#,##0"")" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub UserForm_Initialize()" & vbCrLf
    c = c & "    Dim ws As Worksheet, r As Long, lastR As Long" & vbCrLf
    c = c & "    Set ws = ThisWorkbook.Worksheets(""Stock Purchases"")" & vbCrLf
    c = c & "    r = FindNextDataRow(ws, 1, 5)" & vbCrLf
    c = c & "    txtPO.Value = ""PO-"" & CStr(3001 + (r - 5))" & vbCrLf
    c = c & "    txtDate.Value = Format$(Date, ""yyyy-mm-dd"")" & vbCrLf
    c = c & "    txtQty.Value = ""1"": txtCost.Value = ""0""" & vbCrLf
    c = c & "    cboStatus.List = Array(""Received"", ""Ordered"", ""Cancelled"")" & vbCrLf
    c = c & "    cboStatus.Value = ""Received""" & vbCrLf
    c = c & "    cboPay.List = Array(""Mobile Money"", ""Cash"", ""Bank Transfer"", ""Corporate Card"", ""Check"")" & vbCrLf
    c = c & "    cboPay.Value = ""Mobile Money""" & vbCrLf
    c = c & "    PopulateSupplierCombo cboSup" & vbCrLf
    c = c & "    Set ws = ThisWorkbook.Worksheets(""Inventory"")" & vbCrLf
    c = c & "    lastR = SafeSheetEnd(""Inventory"", 2, 5)" & vbCrLf
    c = c & "    For r = 5 To lastR" & vbCrLf
    c = c & "        If Trim$(CStr(ws.Cells(r, 1).Value)) <> """" Then cboSKU.AddItem CStr(ws.Cells(r, 1).Value)" & vbCrLf
    c = c & "    Next r" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub cboSKU_Change()" & vbCrLf
    c = c & "    Dim ws As Worksheet, r As Long, lastR As Long" & vbCrLf
    c = c & "    Set ws = ThisWorkbook.Worksheets(""Inventory"")" & vbCrLf
    c = c & "    lastR = SafeSheetEnd(""Inventory"", 2, 5)" & vbCrLf
    c = c & "    For r = 5 To lastR" & vbCrLf
    c = c & "        If UCase$(Trim$(CStr(ws.Cells(r, 1).Value))) = UCase$(Trim$(cboSKU.Value)) Then" & vbCrLf
    c = c & "            lblSkuInfo.Caption = ws.Cells(r, 2).Value & "" | "" & ws.Cells(r, 5).Value & "" | In stock: "" & ws.Cells(r, 6).Value" & vbCrLf
    c = c & "            txtCost.Value = CStr(Val(ws.Cells(r, 8).Value))" & vbCrLf
    c = c & "            If Trim$(cboSup.Value) = """" Then cboSup.Value = CStr(ws.Cells(r, 4).Value)" & vbCrLf
    c = c & "            Exit For" & vbCrLf
    c = c & "        End If" & vbCrLf
    c = c & "    Next r" & vbCrLf
    c = c & "    UpdatePreview" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub txtQty_Change()" & vbCrLf
    c = c & "    UpdatePreview" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub txtCost_Change()" & vbCrLf
    c = c & "    UpdatePreview" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub btnSave_Click()" & vbCrLf
    c = c & "    If Trim$(txtPO.Value) = """" Or Trim$(cboSKU.Value) = """" Or Val(txtQty.Value) <= 0 Then" & vbCrLf
    c = c & "        MsgBox ""Enter PO No., SKU, and positive Quantity."", vbExclamation" & vbCrLf
    c = c & "        Exit Sub" & vbCrLf
    c = c & "    End If" & vbCrLf
    c = c & "    Dim wsP As Worksheet, wsI As Worksheet, nr As Long, invEnd As Long, r As Long" & vbCrLf
    c = c & "    Set wsP = ThisWorkbook.Worksheets(""Stock Purchases"")" & vbCrLf
    c = c & "    Set wsI = ThisWorkbook.Worksheets(""Inventory"")" & vbCrLf
    c = c & "    nr = EnsureWritableRow(wsP, FindNextDataRow(wsP, 1, 5))" & vbCrLf
    c = c & "    invEnd = SafeSheetEnd(""Inventory"", 2, 5)" & vbCrLf
    c = c & "    wsP.Cells(nr, 1).Value = Trim$(txtPO.Value)" & vbCrLf
    c = c & "    wsP.Cells(nr, 2).Value = Trim$(txtDate.Value)" & vbCrLf
    c = c & "    wsP.Cells(nr, 3).Value = Trim$(cboSup.Value)" & vbCrLf
    c = c & "    wsP.Cells(nr, 4).Value = UCase$(Trim$(cboSKU.Value))" & vbCrLf
    c = c & "    wsP.Cells(nr, 8).Value = Val(txtQty.Value)" & vbCrLf
    c = c & "    wsP.Cells(nr, 9).Value = Val(txtCost.Value)" & vbCrLf
    c = c & "    wsP.Cells(nr, 11).Value = cboPay.Value" & vbCrLf
    c = c & "    wsP.Cells(nr, 12).Value = cboStatus.Value" & vbCrLf
    c = c & "    wsP.Cells(nr, 13).Value = Trim$(txtNotes.Value)" & vbCrLf
    c = c & "    ApplyRowLinkFormulas wsP, nr" & vbCrLf
    c = c & "    EnsureSupplierExists Trim$(cboSup.Value), CStr(wsP.Cells(nr, 6).Value), ""Auto-added from Purchase "" & txtPO.Value" & vbCrLf
    c = c & "    If LCase$(cboStatus.Value) = ""received"" Then" & vbCrLf
    c = c & "        For r = 5 To invEnd" & vbCrLf
    c = c & "            If UCase$(Trim$(CStr(wsI.Cells(r, 1).Value))) = UCase$(Trim$(cboSKU.Value)) Then" & vbCrLf
    c = c & "                wsI.Cells(r, 6).Value = Val(wsI.Cells(r, 6).Value) + Val(txtQty.Value)" & vbCrLf
    c = c & "                If Val(txtCost.Value) > 0 Then wsI.Cells(r, 8).Value = Val(txtCost.Value)" & vbCrLf
    c = c & "                Exit For" & vbCrLf
    c = c & "            End If" & vbCrLf
    c = c & "        Next r" & vbCrLf
    c = c & "    End If" & vbCrLf
    c = c & "    wsP.Activate" & vbCrLf
    c = c & "    wsP.Cells(nr, 1).Select" & vbCrLf
    c = c & "    RecordAuditEvent gCurrentUser, ""Add Purchase"", ""Success"", txtPO.Value" & vbCrLf
    c = c & "    Unload Me" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub btnCancel_Click()" & vbCrLf
    c = c & "    Unload Me" & vbCrLf
    c = c & "End Sub" & vbCrLf
    uf.CodeModule.AddFromString c
End Sub

Private Sub BuildExpenseEntryUF(ByVal vbProj As Object)
    Dim uf As Object, d As Object, c As String
    Set uf = CreateFreshUserForm(vbProj, "frmExpenseEntry", "Expense Data Entry", 400, 310)
    Set d = uf.Designer
    AddUFHeader d, 394, "Expense & Bill Entry", "Record operating costs & vendor bills"
    AddUFLabel d, "l1", "Ref No.", 14, 58, 115: AddUFText d, "txtRef", 14, 73, 115, 21, 0
    AddUFLabel d, "l2", "Date", 139, 58, 100: AddUFText d, "txtDate", 139, 73, 100, 21, 1
    AddUFLabel d, "l3", "Category", 249, 58, 131: AddUFCombo d, "cboCat", 249, 73, 131, 21, 2
    AddUFLabel d, "l4", "Vendor / Payee", 14, 100, 366: AddUFText d, "txtVendor", 14, 115, 366, 21, 3
    AddUFLabel d, "l5", "Description", 14, 142, 366: AddUFText d, "txtDesc", 14, 157, 366, 21, 4
    AddUFLabel d, "l6", "Amount (${safeCurrency})", 14, 184, 120: AddUFText d, "txtAmt", 14, 199, 120, 21, 5
    AddUFLabel d, "l7", "Payment Method", 144, 184, 126: AddUFCombo d, "cboPay", 144, 199, 126, 21, 6
    AddUFLabel d, "l8", "Status", 280, 184, 100: AddUFCombo d, "cboStatus", 280, 199, 100, 21, 7
    AddUFBtn d, "btnSave", "Save Expense", 14, 240, 178, 28, RGB(22, 101, 52), vbWhite, True
    AddUFBtn d, "btnCancel", "Cancel", 202, 240, 178, 28, RGB(226, 232, 240), RGB(15, 23, 42), False, True

    c = ""
    c = c & "Option Explicit" & vbCrLf
    c = c & "Private Sub UserForm_Initialize()" & vbCrLf
    c = c & "    Dim ws As Worksheet, r As Long" & vbCrLf
    c = c & "    Set ws = ThisWorkbook.Worksheets(""Expenses"")" & vbCrLf
    c = c & "    r = FindNextDataRow(ws, 1, 5)" & vbCrLf
    c = c & "    txtRef.Value = ""EXP-"" & CStr(2001 + (r - 5))" & vbCrLf
    c = c & "    txtDate.Value = Format$(Date, ""yyyy-mm-dd"")" & vbCrLf
    c = c & "    txtAmt.Value = ""0""" & vbCrLf
    c = c & "    cboCat.List = Array(""Market Stall Rent"", ""Transport & Boda"", ""Utilities & Water"", ""Packaging & Sacks"", ""Staff Meals"", ""Milling & Grinding"", ""Licenses & URA"", ""Other"")" & vbCrLf
    c = c & "    cboCat.Value = ""Transport & Boda""" & vbCrLf
    c = c & "    cboPay.List = Array(""Mobile Money"", ""Cash"", ""Bank Transfer"", ""Corporate Card"", ""Check"")" & vbCrLf
    c = c & "    cboPay.Value = ""Mobile Money""" & vbCrLf
    c = c & "    cboStatus.List = Array(""Paid"", ""Pending"", ""Scheduled"")" & vbCrLf
    c = c & "    cboStatus.Value = ""Paid""" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub btnSave_Click()" & vbCrLf
    c = c & "    If Trim$(txtVendor.Value) = """" Or Val(txtAmt.Value) <= 0 Then" & vbCrLf
    c = c & "        MsgBox ""Enter Vendor and positive Amount."", vbExclamation" & vbCrLf
    c = c & "        Exit Sub" & vbCrLf
    c = c & "    End If" & vbCrLf
    c = c & "    Dim ws As Worksheet, nr As Long" & vbCrLf
    c = c & "    Set ws = ThisWorkbook.Worksheets(""Expenses"")" & vbCrLf
    c = c & "    nr = EnsureWritableRow(ws, FindNextDataRow(ws, 1, 5))" & vbCrLf
    c = c & "    ws.Cells(nr, 1).Value = Trim$(txtRef.Value)" & vbCrLf
    c = c & "    ws.Cells(nr, 2).Value = Trim$(txtDate.Value)" & vbCrLf
    c = c & "    ws.Cells(nr, 3).Value = Trim$(txtVendor.Value)" & vbCrLf
    c = c & "    ws.Cells(nr, 4).Value = cboCat.Value" & vbCrLf
    c = c & "    ws.Cells(nr, 5).Value = Trim$(txtDesc.Value)" & vbCrLf
    c = c & "    ws.Cells(nr, 6).Value = Val(txtAmt.Value)" & vbCrLf
    c = c & "    ws.Cells(nr, 7).Value = cboPay.Value" & vbCrLf
    c = c & "    ws.Cells(nr, 8).Value = cboStatus.Value" & vbCrLf
    c = c & "    ApplyRowLinkFormulas ws, nr" & vbCrLf
    c = c & "    ws.Activate" & vbCrLf
    c = c & "    ws.Cells(nr, 1).Select" & vbCrLf
    c = c & "    RecordAuditEvent gCurrentUser, ""Add Expense"", ""Success"", txtRef.Value" & vbCrLf
    c = c & "    Unload Me" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub btnCancel_Click()" & vbCrLf
    c = c & "    Unload Me" & vbCrLf
    c = c & "End Sub" & vbCrLf
    uf.CodeModule.AddFromString c
End Sub

Private Sub BuildInventoryEntryUF(ByVal vbProj As Object)
    Dim uf As Object, d As Object, c As String
    Set uf = CreateFreshUserForm(vbProj, "frmInventoryEntry", "Inventory & Stock Data Entry", 420, 344)
    Set d = uf.Designer
    AddUFHeader d, 414, "Inventory SKU Entry", "Auto-calculates Stock Value, Reorder Status & Margin %"
    AddUFLabel d, "l1", "SKU Code", 14, 58, 110: AddUFText d, "txtSKU", 14, 73, 110, 21, 0
    AddUFLabel d, "l2", "Product Name", 134, 58, 266: AddUFText d, "txtName", 134, 73, 266, 21, 1
    AddUFLabel d, "l3", "Category", 14, 100, 190: AddUFCombo d, "cboCat", 14, 115, 190, 21, 2
    AddUFLabel d, "l4", "Unit", 214, 100, 90: AddUFCombo d, "cboUnit", 214, 115, 90, 21, 3
    AddUFLabel d, "l5", "Storage Bin", 314, 100, 86: AddUFText d, "txtLoc", 314, 115, 86, 21, 4
    AddUFLabel d, "l6", "Supplier", 14, 142, 386: AddUFCombo d, "cboSup", 14, 157, 386, 21, 5
    AddUFLabel d, "l7", "Opening Qty", 14, 184, 90: AddUFText d, "txtQty", 14, 199, 90, 21, 6
    AddUFLabel d, "l8", "Reorder Lvl", 112, 184, 88: AddUFText d, "txtReo", 112, 199, 88, 21, 7
    AddUFLabel d, "l9", "Unit Cost", 208, 184, 92: AddUFText d, "txtCost", 208, 199, 92, 21, 8
    AddUFLabel d, "l10", "Selling Price", 308, 184, 92: AddUFText d, "txtSell", 308, 199, 92, 21, 9
    AddUFLabel d, "lblCalc", "Stock Value: 0 | Gross Margin: 0.0%", 14, 232, 386, 16, True, RGB(20, 83, 45)
    AddUFBtn d, "btnSave", "Save SKU", 14, 260, 186, 28, RGB(22, 101, 52), vbWhite, True
    AddUFBtn d, "btnCancel", "Cancel", 214, 260, 186, 28, RGB(226, 232, 240), RGB(15, 23, 42), False, True

    c = ""
    c = c & "Option Explicit" & vbCrLf
    c = c & "Private Sub UpdatePreview()" & vbCrLf
    c = c & "    Dim sv As Double, m As Double" & vbCrLf
    c = c & "    sv = Val(txtQty.Value) * Val(txtCost.Value)" & vbCrLf
    c = c & "    If Val(txtSell.Value) > 0 Then m = (Val(txtSell.Value) - Val(txtCost.Value)) / Val(txtSell.Value)" & vbCrLf
    c = c & "    lblCalc.Caption = ""Stock Value: ${safeCurrency} "" & Format$(sv, ""#,##0"") & ""   |   Gross Margin: "" & Format$(m, ""0.0%"")" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub UserForm_Initialize()" & vbCrLf
    c = c & "    Dim ws As Worksheet, r As Long" & vbCrLf
    c = c & "    Set ws = ThisWorkbook.Worksheets(""Inventory"")" & vbCrLf
    c = c & "    r = FindNextDataRow(ws, 2, 5)" & vbCrLf
    c = c & "    txtSKU.Value = GetSettingValue(""SKU Prefix"", ""GRN-"") & CStr(101 + Application.WorksheetFunction.CountIf(ws.Range(""B5:B"" & IIf(r > 5, r - 1, 5)), ""?*""))" & vbCrLf
    c = c & "    txtSKU.Locked = True" & vbCrLf
    c = c & "    txtQty.Value = ""0"": txtReo.Value = ""5"": txtCost.Value = ""0"": txtSell.Value = ""0""" & vbCrLf
    c = c & "    cboCat.List = Array(""Maize & Posho"", ""Beans & Peas"", ""Rice"", ""Millet & Sorghum"", ""G-Nuts & Simsim"", ""Sugar & Salt"", ""Cooking Oil"", ""Other"")" & vbCrLf
    c = c & "    cboCat.Value = ""Beans & Peas""" & vbCrLf
    c = c & "    cboUnit.List = Array(""Kg"", ""50kg Bag"", ""100kg Bag"", ""Tin (20L)"", ""Sack"", ""Litre"", ""Packet"")" & vbCrLf
    c = c & "    cboUnit.Value = ""Kg""" & vbCrLf
    c = c & "    PopulateSupplierCombo cboSup" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub txtQty_Change()" & vbCrLf
    c = c & "    UpdatePreview" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub txtCost_Change()" & vbCrLf
    c = c & "    UpdatePreview" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub txtSell_Change()" & vbCrLf
    c = c & "    UpdatePreview" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub btnSave_Click()" & vbCrLf
    c = c & "    If Trim$(txtName.Value) = """" Then" & vbCrLf
    c = c & "        MsgBox ""Enter Product Name."", vbExclamation" & vbCrLf
    c = c & "        Exit Sub" & vbCrLf
    c = c & "    End If" & vbCrLf
    c = c & "    Dim ws As Worksheet, nr As Long" & vbCrLf
    c = c & "    Set ws = ThisWorkbook.Worksheets(""Inventory"")" & vbCrLf
    c = c & "    nr = EnsureWritableRow(ws, FindNextDataRow(ws, 2, 5))" & vbCrLf
    c = c & "    ws.Cells(nr, 2).Value = Trim$(txtName.Value)" & vbCrLf
    c = c & "    ws.Cells(nr, 3).Value = cboCat.Value" & vbCrLf
    c = c & "    ws.Cells(nr, 4).Value = Trim$(cboSup.Value)" & vbCrLf
    c = c & "    ws.Cells(nr, 5).Value = cboUnit.Value" & vbCrLf
    c = c & "    ws.Cells(nr, 6).Value = Val(txtQty.Value)" & vbCrLf
    c = c & "    ws.Cells(nr, 7).Value = Val(txtReo.Value)" & vbCrLf
    c = c & "    ws.Cells(nr, 8).Value = Val(txtCost.Value)" & vbCrLf
    c = c & "    ws.Cells(nr, 9).Value = Val(txtSell.Value)" & vbCrLf
    c = c & "    ws.Cells(nr, 11).Value = Trim$(txtLoc.Value)" & vbCrLf
    c = c & "    ApplyRowLinkFormulas ws, nr" & vbCrLf
    c = c & "    EnsureSupplierExists Trim$(cboSup.Value), cboCat.Value, ""Auto-added from Inventory "" & CStr(ws.Cells(nr, 1).Value)" & vbCrLf
    c = c & "    ws.Activate" & vbCrLf
    c = c & "    ws.Cells(nr, 1).Select" & vbCrLf
    c = c & "    RecordAuditEvent gCurrentUser, ""Add Inventory"", ""Success"", CStr(ws.Cells(nr, 1).Value)" & vbCrLf
    c = c & "    Unload Me" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub btnCancel_Click()" & vbCrLf
    c = c & "    Unload Me" & vbCrLf
    c = c & "End Sub" & vbCrLf
    uf.CodeModule.AddFromString c
End Sub

Private Sub BuildCustomerEntryUF(ByVal vbProj As Object)
    Dim uf As Object, d As Object, c As String
    Set uf = CreateFreshUserForm(vbProj, "frmCustomerEntry", "Customer Data Entry", 400, 310)
    Set d = uf.Designer
    AddUFHeader d, 394, "Customer Profile Entry", "Links automatically to Sales, POS & Credit sheets"
    AddUFLabel d, "l1", "Customer ID", 14, 58, 110: AddUFText d, "txtCode", 14, 73, 110, 21, 0
    AddUFLabel d, "l2", "Contact Name", 134, 58, 246: AddUFText d, "txtName", 134, 73, 246, 21, 1
    AddUFLabel d, "l3", "Company / Shop Name", 14, 100, 186: AddUFText d, "txtComp", 14, 115, 186, 21, 2
    AddUFLabel d, "l4", "Phone (+256)", 210, 100, 170: AddUFText d, "txtPhone", 210, 115, 170, 21, 3
    AddUFLabel d, "l5", "Email", 14, 142, 186: AddUFText d, "txtEmail", 14, 157, 186, 21, 4
    AddUFLabel d, "l6", "Location / Area", 210, 142, 170: AddUFText d, "txtLoc", 210, 157, 170, 21, 5
    AddUFLabel d, "l7", "Segment", 14, 184, 186: AddUFCombo d, "cboSeg", 14, 199, 186, 21, 6
    AddUFLabel d, "l8", "Status", 210, 184, 170: AddUFCombo d, "cboStatus", 210, 199, 170, 21, 7
    AddUFBtn d, "btnSave", "Save Customer", 14, 240, 178, 28, RGB(22, 101, 52), vbWhite, True
    AddUFBtn d, "btnCancel", "Cancel", 202, 240, 178, 28, RGB(226, 232, 240), RGB(15, 23, 42), False, True

    c = ""
    c = c & "Option Explicit" & vbCrLf
    c = c & "Private Sub UserForm_Initialize()" & vbCrLf
    c = c & "    Dim ws As Worksheet, r As Long" & vbCrLf
    c = c & "    Set ws = ThisWorkbook.Worksheets(""Customers"")" & vbCrLf
    c = c & "    r = FindNextDataRow(ws, 1, 5)" & vbCrLf
    c = c & "    txtCode.Value = ""CUS-"" & Format$(r - 4, ""000"")" & vbCrLf
    c = c & "    cboSeg.List = Array(""Retail"", ""SMB"", ""Enterprise"", ""Partner"")" & vbCrLf
    c = c & "    cboSeg.Value = ""Retail""" & vbCrLf
    c = c & "    cboStatus.List = Array(""Active"", ""Lead"", ""Inactive"")" & vbCrLf
    c = c & "    cboStatus.Value = ""Active""" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub btnSave_Click()" & vbCrLf
    c = c & "    If Trim$(txtName.Value) = """" Then" & vbCrLf
    c = c & "        MsgBox ""Enter Contact Name."", vbExclamation" & vbCrLf
    c = c & "        Exit Sub" & vbCrLf
    c = c & "    End If" & vbCrLf
    c = c & "    Dim ws As Worksheet, nr As Long" & vbCrLf
    c = c & "    Set ws = ThisWorkbook.Worksheets(""Customers"")" & vbCrLf
    c = c & "    nr = EnsureWritableRow(ws, FindNextDataRow(ws, 1, 5))" & vbCrLf
    c = c & "    ws.Cells(nr, 1).Value = Trim$(txtCode.Value)" & vbCrLf
    c = c & "    ws.Cells(nr, 2).Value = Trim$(txtName.Value)" & vbCrLf
    c = c & "    ws.Cells(nr, 3).Value = Trim$(txtComp.Value)" & vbCrLf
    c = c & "    ws.Cells(nr, 4).Value = Trim$(txtEmail.Value)" & vbCrLf
    c = c & "    ws.Cells(nr, 5).Value = Trim$(txtPhone.Value)" & vbCrLf
    c = c & "    ws.Cells(nr, 6).Value = Trim$(txtLoc.Value)" & vbCrLf
    c = c & "    ws.Cells(nr, 7).Value = cboSeg.Value" & vbCrLf
    c = c & "    ws.Cells(nr, 8).Value = cboStatus.Value" & vbCrLf
    c = c & "    ApplyRowLinkFormulas ws, nr" & vbCrLf
    c = c & "    ws.Activate" & vbCrLf
    c = c & "    ws.Cells(nr, 1).Select" & vbCrLf
    c = c & "    RecordAuditEvent gCurrentUser, ""Add Customer"", ""Success"", txtCode.Value" & vbCrLf
    c = c & "    Unload Me" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub btnCancel_Click()" & vbCrLf
    c = c & "    Unload Me" & vbCrLf
    c = c & "End Sub" & vbCrLf
    uf.CodeModule.AddFromString c
End Sub

Private Sub BuildStaffEntryUF(ByVal vbProj As Object)
    Dim uf As Object, d As Object, c As String
    Set uf = CreateFreshUserForm(vbProj, "frmStaffEntry", "Team & Payroll Data Entry", 400, 326)
    Set d = uf.Designer
    AddUFHeader d, 394, "Staff & Payroll Entry", "Normalizes Monthly, Bi-Weekly & Hourly pay automatically"
    AddUFLabel d, "l1", "Employee ID", 14, 58, 110: AddUFText d, "txtCode", 14, 73, 110, 21, 0
    AddUFLabel d, "l2", "Full Name", 134, 58, 246: AddUFText d, "txtName", 134, 73, 246, 21, 1
    AddUFLabel d, "l3", "Job Title", 14, 100, 186: AddUFText d, "txtRole", 14, 115, 186, 21, 2
    AddUFLabel d, "l4", "Department", 210, 100, 170: AddUFCombo d, "cboDept", 210, 115, 170, 21, 3
    AddUFLabel d, "l5", "Phone", 14, 142, 186: AddUFText d, "txtPhone", 14, 157, 186, 21, 4
    AddUFLabel d, "l6", "Status", 210, 142, 170: AddUFCombo d, "cboStatus", 210, 157, 170, 21, 5
    AddUFLabel d, "l7", "Pay Rate (${safeCurrency})", 14, 184, 186: AddUFText d, "txtRate", 14, 199, 186, 21, 6
    AddUFLabel d, "l8", "Frequency", 210, 184, 170: AddUFCombo d, "cboFreq", 210, 199, 170, 21, 7
    AddUFLabel d, "lblCalc", "Est. Monthly Pay: ${safeCurrency} 0", 14, 228, 366, 16, True, RGB(20, 83, 45)
    AddUFBtn d, "btnSave", "Save Employee", 14, 254, 178, 28, RGB(22, 101, 52), vbWhite, True
    AddUFBtn d, "btnCancel", "Cancel", 202, 254, 178, 28, RGB(226, 232, 240), RGB(15, 23, 42), False, True

    c = ""
    c = c & "Option Explicit" & vbCrLf
    c = c & "Private Sub UpdatePreview()" & vbCrLf
    c = c & "    Dim est As Double" & vbCrLf
    c = c & "    est = Val(txtRate.Value)" & vbCrLf
    c = c & "    If cboFreq.Value = ""Bi-Weekly"" Then est = est * 2.1667" & vbCrLf
    c = c & "    If cboFreq.Value = ""Hourly"" Then est = est * 160" & vbCrLf
    c = c & "    lblCalc.Caption = ""Est. Monthly Pay: ${safeCurrency} "" & Format$(est, ""#,##0"")" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub UserForm_Initialize()" & vbCrLf
    c = c & "    Dim ws As Worksheet, r As Long" & vbCrLf
    c = c & "    Set ws = ThisWorkbook.Worksheets(""Team & Payroll"")" & vbCrLf
    c = c & "    r = FindNextDataRow(ws, 1, 5)" & vbCrLf
    c = c & "    txtCode.Value = ""EMP-"" & Format$(r - 4, ""00"")" & vbCrLf
    c = c & "    txtRate.Value = ""0""" & vbCrLf
    c = c & "    cboDept.List = Array(""Management"", ""Shop Counter"", ""Stock & Weighing"", ""Milling"", ""Delivery & Boda"", ""Bookkeeping"")" & vbCrLf
    c = c & "    cboDept.Value = ""Shop Counter""" & vbCrLf
    c = c & "    cboFreq.List = Array(""Monthly"", ""Bi-Weekly"", ""Hourly"")" & vbCrLf
    c = c & "    cboFreq.Value = ""Monthly""" & vbCrLf
    c = c & "    cboStatus.List = Array(""Active"", ""On Leave"", ""Inactive"")" & vbCrLf
    c = c & "    cboStatus.Value = ""Active""" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub txtRate_Change()" & vbCrLf
    c = c & "    UpdatePreview" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub cboFreq_Change()" & vbCrLf
    c = c & "    UpdatePreview" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub btnSave_Click()" & vbCrLf
    c = c & "    If Trim$(txtName.Value) = """" Then" & vbCrLf
    c = c & "        MsgBox ""Enter Full Name."", vbExclamation" & vbCrLf
    c = c & "        Exit Sub" & vbCrLf
    c = c & "    End If" & vbCrLf
    c = c & "    Dim ws As Worksheet, nr As Long" & vbCrLf
    c = c & "    Set ws = ThisWorkbook.Worksheets(""Team & Payroll"")" & vbCrLf
    c = c & "    nr = EnsureWritableRow(ws, FindNextDataRow(ws, 1, 5))" & vbCrLf
    c = c & "    ws.Cells(nr, 1).Value = Trim$(txtCode.Value)" & vbCrLf
    c = c & "    ws.Cells(nr, 2).Value = Trim$(txtName.Value)" & vbCrLf
    c = c & "    ws.Cells(nr, 3).Value = Trim$(txtRole.Value)" & vbCrLf
    c = c & "    ws.Cells(nr, 4).Value = cboDept.Value" & vbCrLf
    c = c & "    ws.Cells(nr, 6).Value = Trim$(txtPhone.Value)" & vbCrLf
    c = c & "    ws.Cells(nr, 7).Value = Val(txtRate.Value)" & vbCrLf
    c = c & "    ws.Cells(nr, 8).Value = cboFreq.Value" & vbCrLf
    c = c & "    ws.Cells(nr, 10).Value = cboStatus.Value" & vbCrLf
    c = c & "    ws.Cells(nr, 11).Value = Format$(Date, ""yyyy-mm-dd"")" & vbCrLf
    c = c & "    ApplyRowLinkFormulas ws, nr" & vbCrLf
    c = c & "    ws.Activate" & vbCrLf
    c = c & "    ws.Cells(nr, 1).Select" & vbCrLf
    c = c & "    RecordAuditEvent gCurrentUser, ""Add Staff"", ""Success"", txtCode.Value" & vbCrLf
    c = c & "    Unload Me" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub btnCancel_Click()" & vbCrLf
    c = c & "    Unload Me" & vbCrLf
    c = c & "End Sub" & vbCrLf
    uf.CodeModule.AddFromString c
End Sub

Private Sub BuildPosEntryUF(ByVal vbProj As Object)
    Dim uf As Object, d As Object, c As String
    Set uf = CreateFreshUserForm(vbProj, "frmPosEntry", "POS & EFRIS Receipt Entry", 420, 336)
    Set d = uf.Designer
    AddUFHeader d, 414, "POS & EFRIS Counter Entry", "Auto-computes 18% VAT & fills Buyer Phone from Customers"
    AddUFLabel d, "l1", "Receipt No.", 14, 58, 120: AddUFText d, "txtRec", 14, 73, 120, 21, 0
    AddUFLabel d, "l2", "Customer", 144, 58, 256: AddUFCombo d, "cboCust", 144, 73, 256, 21, 1
    AddUFLabel d, "l3", "Buyer TIN (optional)", 14, 100, 186: AddUFText d, "txtTIN", 14, 115, 186, 21, 2
    AddUFLabel d, "l4", "VAT Mode", 210, 100, 190: AddUFCombo d, "cboVAT", 210, 115, 190, 21, 3
    AddUFLabel d, "l5", "Total Amount (${safeCurrency})", 14, 142, 186: AddUFText d, "txtTotal", 14, 157, 186, 21, 4
    AddUFLabel d, "l6", "Payment Method", 210, 142, 190: AddUFCombo d, "cboPay", 210, 157, 190, 21, 5
    AddUFLabel d, "l7", "MoMo / Txn Ref", 14, 184, 186: AddUFText d, "txtRef", 14, 199, 186, 21, 6
    AddUFLabel d, "l8", "EFRIS FDN (optional)", 210, 184, 190: AddUFText d, "txtFDN", 210, 199, 190, 21, 7
    AddUFLabel d, "lblCalc", "Extracted VAT: ${safeCurrency} 0", 14, 232, 386, 16, True, RGB(20, 83, 45)
    AddUFBtn d, "btnSave", "Record POS Receipt", 14, 260, 186, 28, RGB(22, 101, 52), vbWhite, True
    AddUFBtn d, "btnCancel", "Cancel", 214, 260, 186, 28, RGB(226, 232, 240), RGB(15, 23, 42), False, True

    c = ""
    c = c & "Option Explicit" & vbCrLf
    c = c & "Private Sub UpdatePreview()" & vbCrLf
    c = c & "    Dim v As Double" & vbCrLf
    c = c & "    If Left$(cboVAT.Value, 8) = ""Standard"" Then v = Round(Val(txtTotal.Value) * 18 / 118, 0)" & vbCrLf
    c = c & "    lblCalc.Caption = ""Extracted VAT: ${safeCurrency} "" & Format$(v, ""#,##0"") & ""   |   Net Ex-VAT: ${safeCurrency} "" & Format$(Val(txtTotal.Value) - v, ""#,##0"")" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub UserForm_Initialize()" & vbCrLf
    c = c & "    Dim ws As Worksheet, r As Long, nm As String, lastR As Long" & vbCrLf
    c = c & "    Set ws = ThisWorkbook.Worksheets(""POS & EFRIS"")" & vbCrLf
    c = c & "    r = FindNextDataRow(ws, 1, 5)" & vbCrLf
    c = c & "    txtRec.Value = ""POS-"" & Format$(r - 4, ""0000"")" & vbCrLf
    c = c & "    txtTotal.Value = ""0""" & vbCrLf
    c = c & "    cboVAT.List = Array(""Standard 18%"", ""Zero-Rated 0%"", ""Exempt"")" & vbCrLf
    c = c & "    cboVAT.Value = ""Standard 18%""" & vbCrLf
    c = c & "    cboPay.List = Array(""Cash"", ""MTN MoMo"", ""Airtel Money"", ""Bank Transfer"", ""Card"", ""Credit"")" & vbCrLf
    c = c & "    cboPay.Value = ""MTN MoMo""" & vbCrLf
    c = c & "    On Error Resume Next" & vbCrLf
    c = c & "    cboCust.AddItem ""Walk-in Customer""" & vbCrLf
    c = c & "    Set ws = ThisWorkbook.Worksheets(""Customers"")" & vbCrLf
    c = c & "    lastR = Application.WorksheetFunction.Max(ws.Cells(ws.Rows.Count, 2).End(xlUp).Row, ws.Cells(ws.Rows.Count, 3).End(xlUp).Row)" & vbCrLf
    c = c & "    For r = 5 To lastR" & vbCrLf
    c = c & "        nm = Trim$(CStr(ws.Cells(r, 3).Value))" & vbCrLf
    c = c & "        If nm = """" Then nm = Trim$(CStr(ws.Cells(r, 2).Value))" & vbCrLf
    c = c & "        If nm <> """" Then cboCust.AddItem nm" & vbCrLf
    c = c & "    Next r" & vbCrLf
    c = c & "    cboCust.Value = ""Walk-in Customer""" & vbCrLf
    c = c & "    On Error GoTo 0" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub cboCust_Change()" & vbCrLf
    c = c & "    Dim ws As Worksheet, r As Long, lastR As Long, ph As String" & vbCrLf
    c = c & "    ph = """"" & vbCrLf
    c = c & "    On Error Resume Next" & vbCrLf
    c = c & "    Set ws = ThisWorkbook.Worksheets(""Customers"")" & vbCrLf
    c = c & "    lastR = Application.WorksheetFunction.Max(ws.Cells(ws.Rows.Count, 2).End(xlUp).Row, ws.Cells(ws.Rows.Count, 3).End(xlUp).Row)" & vbCrLf
    c = c & "    For r = 5 To lastR" & vbCrLf
    c = c & "        If StrComp(Trim$(CStr(ws.Cells(r, 3).Value)), Trim$(cboCust.Value), vbTextCompare) = 0 Or StrComp(Trim$(CStr(ws.Cells(r, 2).Value)), Trim$(cboCust.Value), vbTextCompare) = 0 Then" & vbCrLf
    c = c & "            ph = Trim$(CStr(ws.Cells(r, 5).Value)): Exit For" & vbCrLf
    c = c & "        End If" & vbCrLf
    c = c & "    Next r" & vbCrLf
    c = c & "    On Error GoTo 0" & vbCrLf
    c = c & "    If ph <> """" Then l2.Caption = ""Customer ("" & ph & "")"" Else l2.Caption = ""Customer""" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub txtTotal_Change()" & vbCrLf
    c = c & "    UpdatePreview" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub cboVAT_Change()" & vbCrLf
    c = c & "    UpdatePreview" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub btnSave_Click()" & vbCrLf
    c = c & "    If Trim$(txtRec.Value) = """" Or Val(txtTotal.Value) <= 0 Then" & vbCrLf
    c = c & "        MsgBox ""Enter Receipt No. and positive Total."", vbExclamation" & vbCrLf
    c = c & "        Exit Sub" & vbCrLf
    c = c & "    End If" & vbCrLf
    c = c & "    Dim ws As Worksheet, nr As Long" & vbCrLf
    c = c & "    Set ws = ThisWorkbook.Worksheets(""POS & EFRIS"")" & vbCrLf
    c = c & "    nr = EnsureWritableRow(ws, FindNextDataRow(ws, 1, 5))" & vbCrLf
    c = c & "    ws.Cells(nr, 1).Value = Trim$(txtRec.Value)" & vbCrLf
    c = c & "    ws.Cells(nr, 2).Value = Format$(Date, ""yyyy-mm-dd"")" & vbCrLf
    c = c & "    ws.Cells(nr, 3).Value = Format$(Now, ""hh:nn"")" & vbCrLf
    c = c & "    ws.Cells(nr, 4).Value = Trim$(cboCust.Value)" & vbCrLf
    c = c & "    ws.Cells(nr, 5).Value = Trim$(txtTIN.Value)" & vbCrLf
    c = c & "    ws.Cells(nr, 6).Value = IIf(gCurrentUser <> """", gCurrentUser, ""admin"")" & vbCrLf
    c = c & "    ws.Cells(nr, 7).Value = cboVAT.Value" & vbCrLf
    c = c & "    ws.Cells(nr, 9).Value = Val(txtTotal.Value)" & vbCrLf
    c = c & "    ws.Cells(nr, 10).Value = cboPay.Value" & vbCrLf
    c = c & "    ws.Cells(nr, 11).Value = Trim$(txtRef.Value)" & vbCrLf
    c = c & "    ws.Cells(nr, 12).Value = Trim$(txtFDN.Value)" & vbCrLf
    c = c & "    ApplyRowLinkFormulas ws, nr" & vbCrLf
    c = c & "    ws.Activate" & vbCrLf
    c = c & "    ws.Cells(nr, 1).Select" & vbCrLf
    c = c & "    RecordAuditEvent gCurrentUser, ""Add POS Receipt"", ""Success"", txtRec.Value" & vbCrLf
    c = c & "    Unload Me" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub btnCancel_Click()" & vbCrLf
    c = c & "    Unload Me" & vbCrLf
    c = c & "End Sub" & vbCrLf
    uf.CodeModule.AddFromString c
End Sub

Private Sub BuildAccountEntryUF(ByVal vbProj As Object)
    Dim uf As Object, d As Object, c As String
    Set uf = CreateFreshUserForm(vbProj, "frmAccountEntry", "Accounts & Wallet Entry", 400, 310)
    Set d = uf.Designer
    AddUFHeader d, 394, "Till, MoMo & Bank Entry", "Updates wallet balances on sheet & Dashboard live"
    AddUFLabel d, "l1", "Ref No.", 14, 58, 120: AddUFText d, "txtRef", 14, 73, 120, 21, 0
    AddUFLabel d, "l2", "Account / Wallet", 144, 58, 236: AddUFCombo d, "cboAcct", 144, 73, 236, 21, 1
    AddUFLabel d, "l3", "Entry Type", 14, 100, 186: AddUFCombo d, "cboType", 14, 115, 186, 21, 2
    AddUFLabel d, "l4", "Direction", 210, 100, 170: AddUFCombo d, "cboDir", 210, 115, 170, 21, 3
    AddUFLabel d, "l5", "Amount (${safeCurrency})", 14, 142, 186: AddUFText d, "txtAmt", 14, 157, 186, 21, 4
    AddUFLabel d, "l6", "Status", 210, 142, 170: AddUFCombo d, "cboStatus", 210, 157, 170, 21, 5
    AddUFLabel d, "l7", "Description", 14, 184, 366: AddUFText d, "txtDesc", 14, 199, 366, 21, 6
    AddUFBtn d, "btnSave", "Save Ledger Entry", 14, 240, 178, 28, RGB(22, 101, 52), vbWhite, True
    AddUFBtn d, "btnCancel", "Cancel", 202, 240, 178, 28, RGB(226, 232, 240), RGB(15, 23, 42), False, True

    c = ""
    c = c & "Option Explicit" & vbCrLf
    c = c & "Private Sub UserForm_Initialize()" & vbCrLf
    c = c & "    Dim ws As Worksheet, r As Long" & vbCrLf
    c = c & "    Set ws = ThisWorkbook.Worksheets(""Accounts & Till"")" & vbCrLf
    c = c & "    r = FindNextDataRow(ws, 1, 5)" & vbCrLf
    c = c & "    txtRef.Value = ""ACC-"" & Format$(r - 4, ""0000"")" & vbCrLf
    c = c & "    txtAmt.Value = ""0""" & vbCrLf
    c = c & "    cboAcct.List = Array(""Cash Drawer"", ""MTN MoMo Wallet"", ""Airtel Money Wallet"", ""Bank Account"")" & vbCrLf
    c = c & "    cboAcct.Value = ""Cash Drawer""" & vbCrLf
    c = c & "    cboType.List = Array(""POS Sale"", ""Credit Repayment"", ""Float Top-Up"", ""Expense"", ""Bank Deposit"", ""Withdrawal"")" & vbCrLf
    c = c & "    cboType.Value = ""POS Sale""" & vbCrLf
    c = c & "    cboDir.List = Array(""In"", ""Out"")" & vbCrLf
    c = c & "    cboDir.Value = ""In""" & vbCrLf
    c = c & "    cboStatus.List = Array(""Posted"", ""Pending"", ""Reconciled"")" & vbCrLf
    c = c & "    cboStatus.Value = ""Posted""" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub btnSave_Click()" & vbCrLf
    c = c & "    If Val(txtAmt.Value) <= 0 Then" & vbCrLf
    c = c & "        MsgBox ""Enter a positive Amount."", vbExclamation" & vbCrLf
    c = c & "        Exit Sub" & vbCrLf
    c = c & "    End If" & vbCrLf
    c = c & "    Dim ws As Worksheet, nr As Long" & vbCrLf
    c = c & "    Set ws = ThisWorkbook.Worksheets(""Accounts & Till"")" & vbCrLf
    c = c & "    nr = EnsureWritableRow(ws, FindNextDataRow(ws, 1, 5))" & vbCrLf
    c = c & "    ws.Cells(nr, 1).Value = Trim$(txtRef.Value)" & vbCrLf
    c = c & "    ws.Cells(nr, 2).Value = Format$(Date, ""yyyy-mm-dd"")" & vbCrLf
    c = c & "    ws.Cells(nr, 3).Value = cboAcct.Value" & vbCrLf
    c = c & "    ws.Cells(nr, 4).Value = cboType.Value" & vbCrLf
    c = c & "    ws.Cells(nr, 5).Value = cboDir.Value" & vbCrLf
    c = c & "    ws.Cells(nr, 6).Value = Val(txtAmt.Value)" & vbCrLf
    c = c & "    ws.Cells(nr, 7).Value = Trim$(txtDesc.Value)" & vbCrLf
    c = c & "    ws.Cells(nr, 8).Value = IIf(gCurrentUser <> """", gCurrentUser, ""admin"")" & vbCrLf
    c = c & "    ws.Cells(nr, 9).Value = cboStatus.Value" & vbCrLf
    c = c & "    ApplyRowLinkFormulas ws, nr" & vbCrLf
    c = c & "    ws.Activate" & vbCrLf
    c = c & "    ws.Cells(nr, 1).Select" & vbCrLf
    c = c & "    RecordAuditEvent gCurrentUser, ""Add Account Entry"", ""Success"", txtRef.Value" & vbCrLf
    c = c & "    Unload Me" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub btnCancel_Click()" & vbCrLf
    c = c & "    Unload Me" & vbCrLf
    c = c & "End Sub" & vbCrLf
    uf.CodeModule.AddFromString c
End Sub

Private Sub BuildCreditEntryUF(ByVal vbProj As Object)
    Dim uf As Object, d As Object, c As String
    Set uf = CreateFreshUserForm(vbProj, "frmCreditEntry", "Credit & Debtors Data Entry", 420, 326)
    Set d = uf.Designer
    AddUFHeader d, 414, "Credit & Debtors Entry", "Auto-fills Phone & calculates Overdue/Partial/Paid status"
    AddUFLabel d, "l1", "Credit Ref", 14, 58, 120: AddUFText d, "txtRef", 14, 73, 120, 21, 0
    AddUFLabel d, "l2", "Due Date (yyyy-mm-dd)", 144, 58, 126: AddUFText d, "txtDue", 144, 73, 126, 21, 1
    AddUFLabel d, "l3", "Customer", 280, 58, 120: AddUFCombo d, "cboCust", 280, 73, 120, 21, 2
    AddUFLabel d, "l4", "Items Summary", 14, 100, 386: AddUFText d, "txtItems", 14, 115, 386, 21, 3
    AddUFLabel d, "l5", "Original Amount (${safeCurrency})", 14, 142, 186: AddUFText d, "txtOrig", 14, 157, 186, 21, 4
    AddUFLabel d, "l6", "Amount Paid (${safeCurrency})", 210, 142, 190: AddUFText d, "txtPaid", 210, 157, 190, 21, 5
    AddUFLabel d, "lblCalc", "Balance Owed: ${safeCurrency} 0", 14, 194, 386, 16, True, RGB(20, 83, 45)
    AddUFBtn d, "btnSave", "Save Credit Entry", 14, 224, 186, 28, RGB(22, 101, 52), vbWhite, True
    AddUFBtn d, "btnCancel", "Cancel", 214, 224, 186, 28, RGB(226, 232, 240), RGB(15, 23, 42), False, True

    c = ""
    c = c & "Option Explicit" & vbCrLf
    c = c & "Private Sub UpdatePreview()" & vbCrLf
    c = c & "    lblCalc.Caption = ""Balance Owed: ${safeCurrency} "" & Format$(Val(txtOrig.Value) - Val(txtPaid.Value), ""#,##0"")" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub UserForm_Initialize()" & vbCrLf
    c = c & "    Dim ws As Worksheet, r As Long, nm As String, lastR As Long" & vbCrLf
    c = c & "    Set ws = ThisWorkbook.Worksheets(""Credit & Debtors"")" & vbCrLf
    c = c & "    r = FindNextDataRow(ws, 1, 5)" & vbCrLf
    c = c & "    txtRef.Value = ""CRD-"" & Format$(r - 4, ""0000"")" & vbCrLf
    c = c & "    txtDue.Value = Format$(Date + 14, ""yyyy-mm-dd"")" & vbCrLf
    c = c & "    txtOrig.Value = ""0"": txtPaid.Value = ""0""" & vbCrLf
    c = c & "    On Error Resume Next" & vbCrLf
    c = c & "    Set ws = ThisWorkbook.Worksheets(""Customers"")" & vbCrLf
    c = c & "    lastR = Application.WorksheetFunction.Max(ws.Cells(ws.Rows.Count, 2).End(xlUp).Row, ws.Cells(ws.Rows.Count, 3).End(xlUp).Row)" & vbCrLf
    c = c & "    For r = 5 To lastR" & vbCrLf
    c = c & "        nm = Trim$(CStr(ws.Cells(r, 3).Value))" & vbCrLf
    c = c & "        If nm = """" Then nm = Trim$(CStr(ws.Cells(r, 2).Value))" & vbCrLf
    c = c & "        If nm <> """" Then cboCust.AddItem nm" & vbCrLf
    c = c & "    Next r" & vbCrLf
    c = c & "    On Error GoTo 0" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub cboCust_Change()" & vbCrLf
    c = c & "    Dim ws As Worksheet, r As Long, lastR As Long, ph As String" & vbCrLf
    c = c & "    ph = """"" & vbCrLf
    c = c & "    On Error Resume Next" & vbCrLf
    c = c & "    Set ws = ThisWorkbook.Worksheets(""Customers"")" & vbCrLf
    c = c & "    lastR = Application.WorksheetFunction.Max(ws.Cells(ws.Rows.Count, 2).End(xlUp).Row, ws.Cells(ws.Rows.Count, 3).End(xlUp).Row)" & vbCrLf
    c = c & "    For r = 5 To lastR" & vbCrLf
    c = c & "        If StrComp(Trim$(CStr(ws.Cells(r, 3).Value)), Trim$(cboCust.Value), vbTextCompare) = 0 Or StrComp(Trim$(CStr(ws.Cells(r, 2).Value)), Trim$(cboCust.Value), vbTextCompare) = 0 Then" & vbCrLf
    c = c & "            ph = Trim$(CStr(ws.Cells(r, 5).Value)): Exit For" & vbCrLf
    c = c & "        End If" & vbCrLf
    c = c & "    Next r" & vbCrLf
    c = c & "    On Error GoTo 0" & vbCrLf
    c = c & "    If ph <> """" Then l3.Caption = ""Customer ("" & ph & "")"" Else l3.Caption = ""Customer""" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub txtOrig_Change()" & vbCrLf
    c = c & "    UpdatePreview" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub txtPaid_Change()" & vbCrLf
    c = c & "    UpdatePreview" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub btnSave_Click()" & vbCrLf
    c = c & "    If Trim$(cboCust.Value) = """" Or Val(txtOrig.Value) <= 0 Then" & vbCrLf
    c = c & "        MsgBox ""Enter Customer and positive Amount."", vbExclamation" & vbCrLf
    c = c & "        Exit Sub" & vbCrLf
    c = c & "    End If" & vbCrLf
    c = c & "    Dim ws As Worksheet, nr As Long" & vbCrLf
    c = c & "    Set ws = ThisWorkbook.Worksheets(""Credit & Debtors"")" & vbCrLf
    c = c & "    nr = EnsureWritableRow(ws, FindNextDataRow(ws, 1, 5))" & vbCrLf
    c = c & "    ws.Cells(nr, 1).Value = Trim$(txtRef.Value)" & vbCrLf
    c = c & "    ws.Cells(nr, 2).Value = Format$(Date, ""yyyy-mm-dd"")" & vbCrLf
    c = c & "    ws.Cells(nr, 3).Value = Trim$(txtDue.Value)" & vbCrLf
    c = c & "    ws.Cells(nr, 4).Value = Trim$(cboCust.Value)" & vbCrLf
    c = c & "    ws.Cells(nr, 6).Value = Trim$(txtItems.Value)" & vbCrLf
    c = c & "    ws.Cells(nr, 7).Value = Val(txtOrig.Value)" & vbCrLf
    c = c & "    ws.Cells(nr, 8).Value = Val(txtPaid.Value)" & vbCrLf
    c = c & "    ApplyRowLinkFormulas ws, nr" & vbCrLf
    c = c & "    ws.Activate" & vbCrLf
    c = c & "    ws.Cells(nr, 1).Select" & vbCrLf
    c = c & "    RecordAuditEvent gCurrentUser, ""Add Credit"", ""Success"", txtRef.Value" & vbCrLf
    c = c & "    Unload Me" & vbCrLf
    c = c & "End Sub" & vbCrLf
    c = c & "Private Sub btnCancel_Click()" & vbCrLf
    c = c & "    Unload Me" & vbCrLf
    c = c & "End Sub" & vbCrLf
    uf.CodeModule.AddFromString c
End Sub`;
}
