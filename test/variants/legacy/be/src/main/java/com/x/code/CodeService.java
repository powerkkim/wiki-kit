package com.x.code;
@Service
public class CodeService {
  private final CodeMapper codeMapper;
  public List<Map> list(String g) { return codeMapper.selectCodeList(g); }
}
