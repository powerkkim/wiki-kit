package com.x.biz;
import org.springframework.stereotype.Service;
@Service
public class BizService {
    private final BizMapper bizMapper;
    public Object list() { return bizMapper.selectList(); }
    public int save() { return bizMapper.updateOne(); }
}
